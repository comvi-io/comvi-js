/**
 * The app's one router hook for client navigations, registered by the route middleware's first
 * client run. It ends each navigation's Comvi work:
 *
 * - the cookie a navigation's guard decided on is written once the navigation commits; an
 *   aborted or cancelled navigation writes nothing (a later guard may abort), and takes only
 *   the cookie it decided itself: a superseded navigation ends while the newer one is under way;
 * - a duplicate navigation, one to the URL on screen, for which the router runs no guard,
 *   supersedes a switch that still loads, as a newer navigation does in the middleware: the
 *   locale on screen stays.
 */
type State = {
  _comviShown?: string;
  _comviCookie?: { ref: { value: string | null | undefined }; value: string; nav: unknown };
  _comviTargetEnds?: true;
  _comviNavigating?: number;
  /** The route of the navigation the router began last. */
  _comviLatest?: unknown;
  /** The instance's own `setLocale()` where the plugin gave the app one that navigates. */
  _comviSet?: (locale: string) => Promise<Error | undefined>;
  $i18n: { locale: string; setLocale(locale: string): Promise<Error | undefined> };
};

/**
 * The switch itself: the instance's own `setLocale()`. In a mode with prefixes the plugin hands
 * the app a `setLocale()` that navigates (the browser's `$i18n` and `useI18n()`); the route
 * middleware and the router hook, which are that navigation's switch, call this one.
 */
export const switchTo = (nuxtApp: object, locale: string): Promise<Error | undefined> =>
  (nuxtApp as State)._comviSet
    ? (nuxtApp as State)._comviSet!(locale)
    : (nuxtApp as State).$i18n.setLocale(locale);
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
    // (16, duplicated); not when it was aborted (4) or cancelled by a newer one (8), whose end
    // leaves the cookie another navigation decided where it is.
    const pending = state._comviCookie;
    const landed = !failure || failure.type === 16;
    if (
      pending &&
      (landed || pending.nav === ((to as { redirectedFrom?: unknown }).redirectedFrom ?? to))
    ) {
      delete state._comviCookie;
      if (landed) pending.ref.value = pending.value;
    }
    // The navigation ended: the next one reads the locale on screen when it starts (a newer
    // navigation that cancelled this one, 8, has read it already).
    if (failure?.type !== 8) delete state._comviShown;
    // No navigation on a server reaches here: this stays out of the server graph.
    if (!import.meta.server && failure?.type === 16 && state._comviNavigating) {
      // Only where the first middleware keeps the note: without it (not registered) nothing
      // would move the note on, and every later navigation would read as superseded.
      if (state._comviLatest) state._comviLatest = to;
      void switchTo(state, state.$i18n.locale);
    }
  });
}

type Popping = { _comviPops?: true; _comviPop?: boolean };
interface HistoryRouter extends RouterLike {
  options?: { history?: { listen(callback: () => void): () => void } };
  onError(handler: () => void): unknown;
}
/** The listener bound last: a new binding (another app, a test's) replaces it. */
let unbind: (() => void) | undefined;

/**
 * Whether the navigation whose guard runs now began with Back or Forward, read once (the next
 * call answers for the next navigation). vue-router's history reports each Back or Forward it
 * acts on (not the one it makes itself to undo an aborted traversal); Nuxt's router without
 * pages has no history object and navigates on the browser's `popstate`. The mark ends with
 * the navigation, however it ends: a Back an earlier guard aborts leaves none for the next one.
 */
export function popped(nuxtApp: object, router: HistoryRouter): boolean {
  const state = nuxtApp as Popping;
  if (!state._comviPops) {
    state._comviPops = true;
    if (unbind) unbind();
    const mark = () => {
      state._comviPop = true;
    };
    const clear = () => {
      state._comviPop = false;
    };
    router.afterEach(clear);
    router.onError(clear);
    const history = router.options && router.options.history;
    if (history) unbind = history.listen(mark);
    else {
      addEventListener("popstate", mark);
      unbind = () => removeEventListener("popstate", mark);
    }
  }
  const was = !!state._comviPop;
  state._comviPop = false;
  return was;
}
