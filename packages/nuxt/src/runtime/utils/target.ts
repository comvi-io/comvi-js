/**
 * The app's one router hook for client navigations, registered by the route middleware's first
 * client run. It ends each navigation's Comvi work:
 *
 * - the cookie a navigation's guard decided on is written once that navigation commits; an
 *   aborted or cancelled navigation writes nothing (a later guard may abort), and another
 *   navigation's landing drops it unwritten: a superseded navigation may have decided it before
 *   a newer one began. Nuxt's router without pages names no navigation (no `redirectedFrom`):
 *   there a landing writes what is pending;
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
/** Whether a newer navigation has begun since `to`'s did (noted by `start.global.ts`). */
export const isOver = (nuxtApp: object, to: unknown): boolean =>
  ((nuxtApp as State)._comviLatest ?? to) !== to;

/**
 * What a middleware whose navigation is over (`isOver`) returns: it ends the navigation the way
 * the router is about to, with what vue-router (4 and 5) takes for its own failure of type 8,
 * "cancelled by a newer navigation" (an Error with that `type` that answers `in` for the
 * router's private mark). Unlike `false` (aborted), the router then leaves the history where the
 * newer navigation put it, for a push and for Back or Forward alike. Nuxt's router without pages
 * drops a navigation for any Error. On the server and in an SPA's first load Nuxt answers an
 * Error with the error page: there the run only stops.
 */
export const endedBy = (nuxtApp: { isHydrating?: boolean }, to: unknown, from: unknown) =>
  import.meta.server || nuxtApp.isHydrating
    ? undefined
    : (new Proxy(Object.assign(new Error(), { type: 8, to, from }), {
        has: (failure, key) => typeof key == "symbol" || key in failure,
      }) as never);

interface RouterLike {
  afterEach(hook: (to: unknown, from: unknown, failure?: { type: number } | void) => void): unknown;
  options?: { history?: unknown };
}

/** The navigation a route belongs to: its first route, which the router hands every redirect of it. */
export const navOf = (to: unknown): unknown =>
  (to as { redirectedFrom?: unknown }).redirectedFrom ?? to;

/**
 * Whether the cookie pending belongs to the navigation `nav`. Only vue-router (the router with a
 * history object) names a navigation's redirects; without it every pending cookie counts as the
 * navigation's own, as before.
 */
export const owns = (
  router: RouterLike,
  pending: { nav: unknown } | undefined,
  nav: unknown,
): boolean => !!pending && (!(router.options && router.options.history) || pending.nav === nav);

export function watchNavigations(nuxtApp: object, router: RouterLike) {
  const state = nuxtApp as State;
  if (state._comviTargetEnds) return;
  state._comviTargetEnds = true;
  // Failure type `16` (vue-router 4 and 5): duplicated, the user asked for the URL on screen.
  router.afterEach((to, _from, failure) => {
    // Written when the navigation lands, also when its redirect lands on the URL on screen
    // (16, duplicated); not when it was aborted (4) or cancelled by a newer one (8), whose end
    // leaves the cookie another navigation decided where it is.
    // Another navigation's landing writes it only where it left the instance in that locale (a
    // link to the URL on screen that ended a switch whose locale had loaded): a retry of that
    // switch then finds the cookie it would have written.
    const pending = state._comviCookie;
    const landed = !failure || failure.type === 16;
    const mine = owns(router, pending, navOf(to));
    if (pending && (landed || mine)) {
      delete state._comviCookie;
      if (landed && (mine || pending.value === state.$i18n.locale))
        pending.ref.value = pending.value;
    }
    // The navigation ended: the next one reads the locale on screen when it starts (a newer
    // navigation that cancelled this one, 8, has read it already).
    if (failure?.type !== 8) delete state._comviShown;
    // No navigation on a server reaches here: this stays out of the server graph.
    if (!import.meta.server && failure?.type === 16) {
      // Only where the first middleware keeps the note: without it (not registered) nothing
      // would move the note on, and every later navigation would read as superseded.
      if (state._comviLatest) state._comviLatest = to;
      if (state._comviNavigating) void switchTo(state, state.$i18n.locale);
    }
  });
}

/** The URLs of the Back and Forward navigations under way (`null`: one without a history object). */
type Popping = { _comviPops?: (string | null)[] };
interface HistoryRouter extends RouterLike {
  options?: { history?: { listen(callback: (to: string) => void): () => void } };
  listening?: boolean;
  onError(handler: (error: unknown, to?: unknown) => void): unknown;
}
/** The listener bound last: a new binding (another app, a test's) replaces it. */
let unbind: (() => void) | undefined;
/** The navigations (first routes) that took a mark. */
const marked = new WeakSet<object>();

/**
 * Whether the navigation `nav` (its first route) began with Back or Forward. vue-router's
 * history reports each Back or Forward it acts on (not the one it makes itself to undo an
 * aborted traversal, nor one while the router does not listen) with its URL, which is the
 * navigation's `fullPath`. The module's first middleware asks first, before any middleware of
 * the app can wait, so the mark goes to the navigation it started, not to a newer one to the
 * same URL; the navigation keeps it, and a Back an earlier guard aborts leaves none. Nuxt's
 * router without pages has no history object and navigates on the browser's `popstate`: there
 * the mark is the next navigation's, and any navigation's end clears it.
 */
export function popped(nuxtApp: object, router: HistoryRouter, nav: unknown): boolean {
  const state = nuxtApp as Popping;
  let pops = state._comviPops;
  if (!pops) {
    const list: (string | null)[] = (pops = state._comviPops = []);
    if (unbind) unbind();
    const end = (to?: unknown) => {
      const i = to ? list.indexOf((navOf(to) as { fullPath: string }).fullPath) : -1;
      if (i >= 0) list.splice(i, 1);
      else for (let j = list.indexOf(null); j >= 0; j = list.indexOf(null)) list.splice(j, 1);
    };
    router.afterEach(end);
    router.onError((_error, to) => end(to));
    const history = router.options && router.options.history;
    if (history)
      unbind = history.listen((to) => void (router.listening !== false && list.push(to)));
    else {
      const mark = () => void (list.includes(null) || list.push(null));
      addEventListener("popstate", mark);
      unbind = () => removeEventListener("popstate", mark);
    }
  }
  if (marked.has(nav as object)) return true;
  let i = pops.indexOf((nav as { fullPath: string }).fullPath);
  if (i < 0) i = pops.indexOf(null);
  if (i >= 0) {
    pops.splice(i, 1);
    marked.add(nav as object);
  }
  return i >= 0;
}
