/**
 * The app's one router hook for client navigations, registered by the route middleware's first
 * client run. It ends each navigation's Comvi work:
 *
 * - the cookie a navigation's guard decided on is written once the navigation commits; an
 *   aborted, cancelled or duplicated navigation writes nothing (a later guard may abort);
 * - a duplicate navigation, one to the URL on screen, for which the router runs no guard,
 *   supersedes a switch that still loads, as a newer navigation does in the middleware: the
 *   locale on screen stays.
 */
type State = {
  _comviShown?: string;
  _comviCookie?: { ref: { value: string | null | undefined }; value: string };
  _comviTargetEnds?: true;
  _comviNavigating?: number;
  _comviNavigation?: number;
  /** The route of the navigation the route middleware ended as superseded. */
  _comviEnded?: unknown;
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
  router.afterEach((to, _from, failure) => {
    // Written when the navigation lands, also when its redirect lands on the URL on screen
    // (16, duplicated); not when it was aborted (4) or cancelled by a newer one (8).
    const pending = state._comviCookie;
    delete state._comviCookie;
    if (pending && (!failure || failure.type === 16)) pending.ref.value = pending.value;
    // A navigation the route middleware ended (4) because a newer one superseded it counts as
    // cancelled; one another guard aborted does not.
    const superseded = failure?.type === 4 && state._comviEnded === to;
    if (failure?.type === 4) delete state._comviEnded;
    // The navigation ended: the next one reads the locale on screen when it starts (a newer
    // navigation that cancelled this one, 8, has read it already).
    if (failure?.type !== 8 && !superseded) delete state._comviShown;
    // No navigation on a server reaches here: this stays out of the server graph.
    if (!import.meta.server && failure?.type === 16 && state._comviNavigating) {
      state._comviNavigation = (state._comviNavigation ?? 0) + 1;
      void state.$i18n.setLocale(state.$i18n.locale);
    }
  });
}
