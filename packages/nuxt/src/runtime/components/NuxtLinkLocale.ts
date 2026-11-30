import { defineComponent, h, computed, type PropType } from "vue";
import { NuxtLink } from "#components";
import { useNuxtApp, useRouter, useRuntimeConfig } from "#app";
import { useLocalePath } from "../composables/useLocalePath";
import { setTarget } from "../utils/target";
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
    const { locales, localeCookie, defaultLocale, localePrefix } = useRuntimeConfig().public.comvi;
    const current = useLocale();
    const nuxtApp = useNuxtApp();
    const router = useRouter();

    // Under `never` a link that names a locale is a locale switch with no URL that names
    // it. The click records the locale for the navigation it starts (in memory,
    // `utils/target.ts`): the route middleware resolves the URL from it.
    // The cookie is written by the middleware once the switch has landed, so a switch that
    // is superseded or aborted records nothing; a link to the page on screen switches when
    // the router reports the duplicate. With `localeCookie: false` a click records nothing.
    const recordLocale = () => {
      const { locale } = props;
      // Only `never` has no URL that names the locale; elsewhere the link's URL does.
      if (localePrefix === "never" && locale && localeCookie && locales.includes(locale))
        setTarget(nuxtApp, router, locale, localizedTo.value);
    };

    // A link to ANOTHER locale is a named switch: its URL names the locale by its prefix,
    // the default locale under `as-needed` included (routing contract 2.4).
    const localizedTo = computed(() => {
      const path = localePath(props.to, props.locale);
      const { locale } = props;
      return locale && locale !== current.value
        ? switchPath(path, locale, defaultLocale, localePrefix)
        : path;
    });

    return () => {
      const { onClick, ...rest } = attrs as { onClick?: (event: MouseEvent) => void };
      return h(
        NuxtLink,
        {
          ...rest,
          to: localizedTo.value,
          onClick: (event: MouseEvent) => {
            onClick?.(event);
            // No `defaultPrevented` check: `RouterLink` has already called
            // `preventDefault()` on every click it turns into a navigation. A modified or
            // non-primary click, a link with a `target` other than `_self` or an `external`
            // one is a page load (NuxtLink renders a plain anchor): nothing to record in
            // this document.
            const { button, metaKey, ctrlKey, shiftKey, altKey } = event;
            const { target, external } = rest as { target?: string; external?: unknown };
            const load =
              (external != null && external !== false) || (!!target && target !== "_self");
            if (!button && !metaKey && !ctrlKey && !shiftKey && !altKey && !load) recordLocale();
          },
        },
        slots,
      );
    };
  },
});
