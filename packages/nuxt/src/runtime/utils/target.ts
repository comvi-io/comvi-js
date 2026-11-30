/**
 * The app's one router hook for locale switches, registered by the first switch (the route
 * middleware). It handles a duplicate navigation, one to the URL on screen, for which the
 * router runs no guard: while a switch still loads, a duplicate supersedes it, as a newer
 * navigation does in the middleware, and the locale on screen stays.
 */
type State = {
  _comviTargetEnds?: true;
  _comviNavigating?: number;
  _comviNavigation?: number;
  $i18n: { locale: string; setLocale(locale: string): Promise<Error | undefined> };
};
interface RouterLike {
  afterEach(hook: (to: unknown, from: unknown, failure?: { type: number } | void) => void): unknown;
}

export function watchNavigations(nuxtApp: object, router: RouterLike) {
  const state = nuxtApp as State;
  if (state._comviTargetEnds) return;
  state._comviTargetEnds = true;
  // Failure type `16` (vue-router 4 and 5): duplicated, the user asked for the URL on screen.
  router.afterEach((_to, _from, failure) => {
    // No navigation on a server reaches here: this stays out of the server graph.
    if (!import.meta.server && failure?.type === 16 && state._comviNavigating) {
      state._comviNavigation = (state._comviNavigation ?? 0) + 1;
      void state.$i18n.setLocale(state.$i18n.locale);
    }
  });
}
