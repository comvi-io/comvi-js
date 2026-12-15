import { useNuxtApp, useRoute, useRouter } from "#app";
import { checkParams } from "#build/comvi.pathnames";
import {
  getCurrentInstance,
  getCurrentScope,
  isRef,
  onActivated,
  onDeactivated,
  onScopeDispose,
  shallowRef,
  toRaw,
  toValue,
  watch,
  type MaybeRefOrGetter,
  type ShallowRef,
} from "vue";
import type { Router } from "vue-router";
import { finishUrl, routingError, type LocaleParams } from "../_vendor/locale-routing";
import type { RouteLike, RoutingConfig } from "../routing/names";
import { routing as baked } from "#build/comvi.routing";

interface Bound {
  /** The URL on screen when the values were set: a plain value applies there only. */
  path: string;
  value: MaybeRefOrGetter<LocaleParams>;
  /** A ref or a getter: read at use, for the route on screen. */
  live: boolean;
  /** Set by the page itself (the route's own component): a name it lacks is an error, not ignored. */
  page: boolean;
  /** Set in a component: one made outside (never released) does not outrank a layout. */
  own: boolean;
}
/**
 * A link the server made from the values: the URL it rendered, the call that made it, and the
 * marker of the anchor it rendered (a `<NuxtLinkLocale>`; a URL string has none).
 */
type Made = { url: string; again: () => string; id?: string };
/** The links the server rewrote in its HTML: the URL it made first → the one it wrote. */
type Sent = Record<string, string>;
type State = {
  _comviLocaleParams?: ShallowRef<Bound | undefined>;
  _comviLocaleBound?: Bound[];
  _comviMade?: Made[];
  _comviSent?: ShallowRef<Sent | undefined>;
  isHydrating?: boolean;
  payload?: { comviLinks?: Sent };
  hook?: (name: string, fn: (ctx: Rendered) => void) => void;
};
type Rendered = {
  ssrContext?: { teleports?: Record<string, string> };
  renderResult?: { html?: string };
};

/** The slot of the component that set values, kept on the Nuxt app (one per request on the server). */
function state(): ShallowRef<Bound | undefined> {
  const nuxtApp = useNuxtApp() as unknown as State;
  return (nuxtApp._comviLocaleParams ??= shallowRef<Bound | undefined>());
}

/** The values of every component active now, in the order they were set (the slot is the last). */
const active = (): Bound[] => ((useNuxtApp() as unknown as State)._comviLocaleBound ??= []);

const usable = (v: unknown) =>
  (typeof v === "string" && v !== "" && v !== "." && v !== "..") || typeof v === "number";

/** From a parent or a layout: the names `route`'s page does not have are left out. */
function pick(values: LocaleParams, route: RouteLike, page: boolean): LocaleParams {
  if (page) return values;
  const out: Record<string, Record<string, unknown>> = {};
  for (const locale of Object.keys(values))
    out[locale] = Object.fromEntries(
      Object.entries(values[locale] ?? {}).filter(([name]) => name in route.params),
    );
  return out as LocaleParams;
}

/**
 * Development: values a page off `comvi.pathnames` cannot use (a name its route does not have,
 * an empty, `.` or `..` value) throw with the core's codes. A page of the map is the core's.
 */
function checkOffMap(route: RouteLike, given: LocaleParams, config: RoutingConfig, page: boolean) {
  const values = pick(given, route, page);
  checkParams(route, values, config);
  for (const locale of Object.keys(values))
    for (const [name, v] of Object.entries(values[locale] ?? {})) {
      if (v === undefined) continue;
      const where = `\`useLocaleParams\` for "${String(route.name)}"`;
      if (!(name in route.params)) {
        if (page) throw routingError("@comvi/nuxt", "param_unknown", where, ` ("${name}")`);
      } else if (!(Array.isArray(v) ? v.length && v.every(usable) : usable(v)))
        throw routingError(
          "@comvi/nuxt",
          "param_value",
          where,
          ` ("${name}": ${JSON.stringify(v)})`,
        );
    }
}

/**
 * Translated parameter values of the page on screen, per locale: the
 * language switch (`useSwitchLocalePath()`, a `<NuxtLinkLocale locale>` link to the page) and
 * `useLocaleHead()`'s hreflang and canonical name each locale's own value. Values are DECODED;
 * `undefined`, like a param a locale does not give, keeps the value on screen. Any page works:
 * a page of `comvi.pathnames` through the map, any other through the router.
 *
 * The values belong to the component that calls it, while it is active: set in its setup and
 * again when a `<KeepAlive>` brings it back, gone when it is unmounted or deactivated. A ref or
 * a getter is read when a link is made, for the route on screen then. A plain value from the
 * page applies to the URL it was set on; from a parent page or a layout, to whatever page is on
 * screen while that component is active (give a layout a getter). From a parent page or a layout, a name the page on screen
 * does not have is ignored; from the page itself it is an error (development: thrown here; a
 * production build gives that locale no URL, as for any value the page cannot use). A switch
 * rendered before the page's setup (in `app.vue` or a layout) names the translated value in
 * the server HTML too: its `href` is rewritten once the app has rendered (`useMadeLinks`).
 *
 * @example
 * ```vue
 * <script setup>
 * const { data } = await useFetch(`/api/posts/${useRoute().params.slug}`)
 * useLocaleParams(() => ({ de: { slug: data.value.slugs.de } }))
 * </script>
 * ```
 */
export function useLocaleParams(value: MaybeRefOrGetter<LocaleParams>): void {
  const route = useRoute();
  const slot = state();
  const list = active();
  const instance = getCurrentInstance();
  let mine: Bound | undefined;
  const bind = () => {
    release();
    const matched = (route.matched ?? []) as { components?: { default?: unknown } }[];
    const own = matched[matched.length - 1]?.components?.default;
    mine = {
      path: route.path,
      value,
      live: isRef(value) || typeof value === "function",
      // Outside a component (a plugin, a test) there is no parent: it counts as the page.
      page: !instance || (!!own && toRaw(own) === toRaw(instance.type)),
      own: !!instance,
    };
    list.push(mine);
    show();
  };
  // The page's own values, else the last set of a component still active (a layout, a parent
  // page): whatever order they were set in (`<KeepAlive>` activates a page before its parent).
  const show = () =>
    (slot.value = list.filter((b) => b.page && b.own).pop() ?? list[list.length - 1]);
  function release() {
    const i = mine ? list.indexOf(mine) : -1;
    if (i < 0) return;
    list.splice(i, 1);
    show();
  }
  bind();
  if (instance) {
    onActivated(bind);
    onDeactivated(release);
  }
  if (getCurrentScope()) onScopeDispose(release);
  // Development: values the page cannot use throw here, with the core's message, and again
  // whenever a ref or a getter gives new ones. In production that locale has no URL.
  if (import.meta.dev) {
    const check = (values: LocaleParams) => checkOffMap(route, values, baked, mine!.page);
    check(toValue(value));
    if (mine!.live && instance) watch(() => toValue(value), check, { deep: true });
  }
}

/**
 * The values for `route`, from the component that set them. Called in a composable's setup:
 * the function it returns runs anywhere (a head entry is resolved outside the Nuxt context).
 * A name `route` does not have is left out when a parent or a layout set it.
 */
export function useCurrentParams(): (route: RouteLike) => LocaleParams | undefined {
  const slot = state();
  return (route) => {
    const own = slot.value;
    // A plain value from the page applies to the URL it was set on; from a parent or a layout
    // it applies while that component is active, whatever page is on screen (one answer per
    // URL, whatever the way there).
    if (!own || (!own.live && own.page && own.path !== route.path)) return;
    const values = toValue(own.value);
    return values && pick(values, route, own.page);
  };
}

/**
 * A switch link to the page on screen (`useSwitchLocalePath()`, a `<NuxtLinkLocale locale>`
 * link to it), passed through as made: `[url, marker]`. Called in a composable's setup.
 *
 * Server: one rendered before the page set its values (a switch in `app.vue` or a layout) names
 * the value on screen. Once the app has rendered, each link is made again from the final values.
 * A `<NuxtLinkLocale>` renders a marker (`mark`), so its own anchor is rewritten and the marker
 * removed; a URL string is matched by value: an `href` attribute that names it as made (in the
 * HTML and its teleports). A link that has no URL any more (`""`) loses its `href`. The links
 * rewritten go to the browser in the payload.
 *
 * Browser: during hydration such a link is the one the server wrote, so hydration matches the
 * server's HTML. Once the app has hydrated the links are live again: every render and computed
 * that read one runs again and tracks the values. A link the server did not rewrite hydrates
 * as made, and the page's values update it as usual.
 */
export function useMadeLinks(): MadeLinks {
  // One of the two, so a build keeps only its side's.
  return import.meta.server ? serverLinks() : browserLinks();
}

type MadeLinks = (
  url: string,
  again: () => string,
  mark?: boolean,
) => [url: string, marker?: string];

function browserLinks(): MadeLinks {
  const nuxtApp = useNuxtApp() as unknown as State;
  let sent = nuxtApp._comviSent;
  if (!sent) {
    const links = nuxtApp.isHydrating ? nuxtApp.payload?.comviLinks : undefined;
    sent = nuxtApp._comviSent = shallowRef(links);
    if (links) nuxtApp.hook?.("app:suspense:resolve", () => (sent!.value = undefined));
  }
  const at = sent;
  return (url) => [at.value?.[url] ?? url];
}

function serverLinks(): MadeLinks {
  const nuxtApp = useNuxtApp() as unknown as State;
  let list = nuxtApp._comviMade;
  if (!list) {
    const made: Made[] = (list = nuxtApp._comviMade = []);
    const router = useRouter();
    // The `href`s a URL string can have: the URL, NuxtLink's (with the app's base path), each
    // with and without a trailing slash (NuxtLink's own `trailingSlash`).
    const forms = (url: string) => {
      const out = [url];
      if (/^\/(?!\/)/.test(url)) out.push(router.resolve(url).href);
      for (const u of [...out]) {
        const i = u.search(/[?#]|$/);
        const path = u.slice(0, i).replace(/\/+$/, "");
        out.push((path || "/") + u.slice(i), path + "/" + u.slice(i));
      }
      return out;
    };
    nuxtApp.hook?.("app:rendered", ({ ssrContext, renderResult }) => {
      // Each link made again (a link made then is not kept again): the marked ones by marker,
      // the URL strings by each form of their `href` as written.
      const marked = new Map<string, [string, string]>();
      const byValue = new Map<string, [string, string, number]>();
      for (const { url, again, id } of made.splice(0)) {
        const fresh = again();
        if (id) marked.set(id, [url, fresh]);
        else if (url && fresh !== url)
          forms(url).forEach((form, i) => byValue.set(escapeAttr(form), [url, fresh, i]));
      }
      if (!marked.size && !byValue.size) return;
      // The links rewritten, for the browser's hydration.
      const sent: Sent = {};
      // The `href` attribute of `[url, fresh]` written as `written`: `fresh` in the same form,
      // or, when it has no URL (""), no `href` (`inert`: the attributes of an inert link).
      const to = (url: string, fresh: string, written: string, form: number, inert = "") => {
        if (fresh === url) return ` href="${written}"`;
        sent[url] = fresh;
        return fresh ? ` href="${escapeAttr(forms(fresh)[form]!)}"` : inert;
      };
      // One pass over each anchor, so a link rewritten is never rewritten again.
      const rewrite = (html: string) =>
        html.replace(/<a\b[^>]*>/g, (tag) => {
          const id = /\sdata-comvi-sw="([^"]*)"/.exec(tag)?.[1];
          const link = id !== undefined && marked.get(id);
          if (id !== undefined) tag = tag.replace(/\sdata-comvi-sw="[^"]*"/, "");
          return tag.replace(/\shref="([^"]*)"/, (attr, value: string) => {
            if (link) {
              const form = forms(link[0]).findIndex((f) => escapeAttr(f) === value);
              return form < 0
                ? attr
                : to(
                    link[0],
                    link[1],
                    value,
                    form,
                    ' role="link" aria-disabled="true" data-comvi-disabled=""',
                  );
            }
            const hit = id === undefined && byValue.get(value);
            return hit ? to(hit[0], hit[1], value, hit[2]) : attr;
          });
        });
      if (renderResult?.html) renderResult.html = rewrite(renderResult.html);
      const teleports = ssrContext?.teleports ?? {};
      for (const key in teleports) teleports[key] = rewrite(teleports[key]!);
      if (Object.keys(sent).length) nuxtApp.payload!.comviLinks = sent;
    });
  }
  const made = list;
  return (url, again, mark) => {
    const id = mark ? String(made.length) : undefined;
    made.push({ url, again, id });
    return [url, id];
  };
}

const ESCAPED: Record<string, string> = {
  "&": "&amp;",
  '"': "&quot;",
  "'": "&#39;",
  "<": "&lt;",
  ">": "&gt;",
};
/** An attribute value as Vue's server renderer writes it. */
const escapeAttr = (value: string) => value.replace(/[&"'<>]/g, (c) => ESCAPED[c]!);

/**
 * The URL of a route OFF `comvi.pathnames` in `locale` with that locale's values merged over its
 * params by name, through the router (the route of the same page in `locale`): `undefined`
 * when the locale gives no values; `""` when they cannot be used (a name the route lacks, an
 * empty, `.` or `..` value) or the router has no such route.
 */
export function offMapPath(
  router: Pick<Router, "resolve">,
  route: RouteLike,
  locale: string,
  values: LocaleParams | undefined,
  routing: RoutingConfig,
  nameIn: (name: string, locale: string) => string,
): string | undefined {
  const own = values && values[locale];
  if (!own || route.name === undefined || route.name === null) return;
  const params: Record<string, unknown> = { ...route.params };
  for (const name of Object.keys(own)) {
    const v = own[name];
    if (v === undefined) continue;
    if (!(name in params) || !(Array.isArray(v) ? v.length && v.every(usable) : usable(v)))
      return "";
    params[name] = Array.isArray(v) ? v.map(String) : String(v);
  }
  try {
    const r = router.resolve({ name: nameIn(String(route.name), locale), params: params as never });
    // The router's URL with the slash policy only, its prefix as it is.
    return r.matched.length ? finishUrl({ ...routing, localePrefix: "never" }, r.path, locale) : "";
  } catch {
    return "";
  }
}
