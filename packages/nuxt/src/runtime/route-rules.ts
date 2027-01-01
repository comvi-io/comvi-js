import { useNuxtApp, useRouter } from "#app";
import { pageOf } from "#build/comvi.pathnames";
import { prefixAt, splitLocalePrefix } from "./_vendor/locale-routing";
import { useRouting } from "./utils/routing";
import { endedBy, isOver, switchTo } from "./utils/target";

type Middleware = (to: never, from: never) => unknown;

/**
 * Nuxt's middleware for the redirects of `routeRules`, run in the browser before the app's and the
 * module's own: a client navigation to a rule's path goes to the rule's target. A switch link of a
 * locale with URLs without a prefix (the default locale's `/en/about` under `as-needed`, every
 * locale's under `never`) is left to the module's middleware, which reads the choice there and
 * records it. No such link is:
 * - an address with no page of that locale behind it, or not the page's own in that locale;
 * - one where only another rule answers (Nuxt's record for it, marked `comviStub` by the module);
 * - one whose rest names a locale again, or of a locale whose URLs are on another domain.
 * Under `prefix-and-default` the link's own path is the page. On a server Nitro has answered the
 * rule.
 */
export const rulesFirst =
  (rules: Middleware) =>
  async (to: { path: string }, from: unknown): Promise<unknown> => {
    if (import.meta.server) return;
    const { routing } = useRouting();
    const { locale, rest } = splitLocalePrefix(to.path, routing.locales, routing.localePrefixes);
    const router = useRouter();
    const dest = locale && routing.destOf ? routing.destOf(locale, 0) : undefined;
    const page = locale && pageOf(rest, locale, locale);
    const use = locale && !(dest && dest.o) ? prefixAt(routing, locale, dest) : 1;
    if (
      locale &&
      use !== 1 &&
      (use === 2 || !splitLocalePrefix(rest, routing.locales, routing.localePrefixes).locale) &&
      // (`t`: outside i18n, or switched off in the locale; `via` 1: the page's own path there)
      !(page && (page.t || page.via > 1)) &&
      // Nuxt's router of an app without pages has no records at all.
      (!router.getRoutes().length ||
        router.resolve(use === 2 ? to.path : rest).matched.some(({ meta }) => !meta.comviStub))
    )
      return;
    const nuxtApp = useNuxtApp();
    const answer = await rules(to as never, from as never);
    // Nuxt 3.12 fetches the rules at the first navigation: a newer one may have begun.
    if (isOver(nuxtApp, to)) return endedBy(nuxtApp, to, from);
    // To another site, which may leave this page open (a download): the navigation ends here, so
    // a switch that still loads for an older one is ended too, and the locale on screen stays.
    if (answer === false && (nuxtApp as { _comviNavigating?: number })._comviNavigating)
      void switchTo(nuxtApp, nuxtApp.$i18n.locale);
    return answer;
  };
