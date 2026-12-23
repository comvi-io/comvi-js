import { effectScope } from "vue";
import { defineNuxtRouteMiddleware, loadPayload, useNuxtApp, useRouter } from "#app";
import type { LocaleParams } from "../_vendor/locale-routing";
import { checkOffMap } from "../composables/useLocaleParams";
import { endedBy, isOver, navOf } from "../utils/target";
import { routing as baked } from "#build/comvi.routing";

/** `null`: the function ran and gave nothing. */
type Values = LocaleParams | null;
type Meta = { localeParams?: unknown; _comviParams?: Values } | undefined;
/** The values in the payload, with the page they are for. */
type Given = { at: string; values: Values };

/** The key in Nuxt's payload: with the data of the page, so an extracted payload has it too. */
const KEY = "comvi:locale-params";

type Matched = { matched?: readonly { path: string }[] };
/** A page: its route and params, whatever the spelling of its URL. */
const pageAt = (route: NuxtRouteLike) => {
  const { matched } = route as Matched;
  return JSON.stringify([
    route.name || (matched && matched.length && matched[matched.length - 1]!.path),
    route.params,
  ]);
};

/**
 * `definePageMeta({ localeParams })`: the page's parameter values per locale, resolved before
 * anything renders, so a switch in `app.vue` or a layout has the translated slug in the server
 * HTML, streamed or not. After the i18n middleware (the locale and the URL are final) and before
 * the page's own middleware, as Nuxt's `validate`.
 *
 * The result is kept on the target route's own `meta`, an object the router makes for every
 * navigation: a cancelled navigation leaves nothing behind, and the page that is leaving keeps
 * its own values until the new one is on screen. The browser runs the function only where
 * nothing has the values: not at hydration (the payload), not for a prerendered or cached page
 * (its payload), not when only the query or the hash changes.
 */
export default defineNuxtRouteMiddleware(async (to: NuxtRouteLike, from?: NuxtRouteLike) => {
  const meta = (to as { meta?: Meta }).meta;
  const give = meta && meta.localeParams;
  if (typeof give !== "function") return;
  const nuxtApp = useNuxtApp();
  const state = nuxtApp as unknown as {
    _processingMiddleware?: unknown;
    _comviOver?: () => void;
  };
  const data = (nuxtApp.payload.data ??= {}) as Record<string, Given | undefined>;
  const at = pageAt(to);

  if (import.meta.server) {
    // Nuxt renders an HTML error page in a second app: no page, no values.
    if ((nuxtApp.ssrContext as { error?: unknown } | undefined)?.error) return;
  } else {
    const hydrating = nuxtApp.isHydrating && nuxtApp.payload.serverRendered;
    // Hydrating the page the server rendered without values (the function threw, an error page):
    // the first render has none either, or it would not match the server's. A link can already
    // be clicked then: that navigation comes from a page on screen.
    const first = !from || !(from as Matched).matched?.length || pageAt(from) === at;
    if (hydrating && !data[KEY] && first) return;
    // The same page with the same function (a nested page's own replaces its parent's).
    const last = from && (from as { meta?: Meta }).meta;
    const known: Given | false | undefined = hydrating
      ? data[KEY]
      : last &&
        last.localeParams === give && { at: pageAt(from), values: last._comviParams as Values };
    if (known && known.at === at && known.values !== undefined) {
      meta!._comviParams = known.values;
      return;
    }
  }

  const over = () => !import.meta.server && isOver(nuxtApp, to);
  /** Nuxt shows an Error of an SPA's first load only: hydration can be superseded like the rest. */
  const end = () =>
    endedBy({ isHydrating: nuxtApp.isHydrating && !nuxtApp.payload.serverRendered }, to, from);
  /** What the function's composables subscribe (`useAsyncData`): until the next landing. */
  const scope = effectScope(true);
  let release: (() => void) | undefined;
  if (!import.meta.server) {
    const router = useRouter();
    const stop = () => {
      offEach();
      offError();
      scope.stop();
    };
    const offEach = router.afterEach((landed, _from, failure) => {
      if (release && over()) release();
      if (failure ? navOf(landed) === navOf(to) : landed !== to) stop();
      else if (!failure) offError();
    });
    // The router runs no `afterEach` for a navigation that throws, itself or in its redirect.
    const offError = router.onError((_error, failed) => {
      if (navOf(failed) === navOf(to)) stop();
    });
  }
  // The wait is not middleware work: with Nuxt's flag on, a `navigateTo()` from a click would
  // only return its target. Off, it navigates and supersedes this navigation, as a link does.
  // A superseded navigation does not wait to the end: Nuxt counts it as running until then.
  const wait = async <T>(work: Promise<T> | T): Promise<T> => {
    const processing = state._processingMiddleware;
    if (import.meta.server) return work;
    delete state._processingMiddleware;
    const superseded = new Promise<never>((_resolve, reject) => (release = () => reject(null)));
    state._comviOver = release;
    try {
      return await Promise.race([work, superseded]);
    } finally {
      if (state._comviOver === release) delete state._comviOver;
      release = undefined;
      if (!over()) state._processingMiddleware = processing;
    }
  };

  let values: Values | undefined;
  try {
    if (!import.meta.server) {
      // Without the query: the values are the page's, and an older Nuxt looks a prerendered
      // payload up with the query, and finds none.
      const payload = await wait(loadPayload(to.path));
      if (over()) return end();
      values = (payload?.data as typeof data | undefined)?.[KEY]?.values;
    }
    if (values === undefined)
      values =
        (await wait(nuxtApp.runWithContext(() => scope.run(() => give(to))) as Promise<Values>)) ??
        null;
  } catch (error) {
    // The page still renders: the switch has what it has without the function.
    if (!over()) console.error("[@comvi/nuxt] `localeParams` of the page failed:", error);
  }
  if (over()) return end();
  if (values === undefined) return;
  if (import.meta.dev && values) checkOffMap(to, values, baked, true, "localeParams");
  meta!._comviParams = values;
  if (import.meta.server) data[KEY] = { at, values };
});
