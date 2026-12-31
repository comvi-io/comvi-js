import { useNuxtApp } from "#app";
import { endedBy, isOver, switchTo } from "./utils/target";

type Middleware = (to: never, from: never) => unknown;

/**
 * Nuxt's middleware for the redirects of `routeRules`, run in the browser before the app's and the
 * module's own: a client navigation to a rule's path goes where the server sends it. Not under a
 * transit prefix (`transitHeads`: the default locale's `/en/about` under `as-needed`, every
 * locale's under `never`), where the switch links go: the module's middleware reads the choice
 * there first, and Nuxt's own run comes after it. On a server Nitro has answered the rule.
 */
export const rulesFirst =
  (rules: Middleware, transit: readonly string[]) =>
  async (to: { path: string }, from: unknown): Promise<unknown> => {
    const head = to.path.split("/")[1]?.toLowerCase();
    if (import.meta.server || transit.some((prefix) => prefix.toLowerCase() === head)) return;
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
