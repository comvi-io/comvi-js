/**
 * The Vue binding over the 0.8 core (mirrors `@comvi/react`).
 *
 * - `createI18n(options)` is core's instance plus `install`: `app.use(i18n)` provides it to
 *   every component of the app and sets the global `$t`. On a server, an instance per request
 *   and an app per request: the app factory creates both.
 * - ONE subscription per instance: a `shallowRef` of its published state, made when the
 *   instance is. Readers take a SLICE through `computed`: `locale` and `dir` re-render only
 *   when they change, `t()` / `$t()` read the whole state (a new snapshot re-renders what
 *   called them — the accepted compromise, as in React).
 * - `useI18n(ns)` holds its namespace from mount to unmount (`KeepAlive`: released on
 *   deactivation, held again on activation), never during setup or render (React: in an
 *   effect); on a server it holds in setup, per request, and the render waits for a load in
 *   `onServerPrefetch` (`renderToString` waits for it, so `handover()` carries it). React
 *   cannot wait in a server render: there the app loads the route's namespaces before it
 *   renders.
 * - `useI18n(ns).T` is a functional component (its namespace is that `useI18n`'s); the
 *   exported `<T>` (T.ts, its own chunk) reads the namespace of its `ns` attribute and loads
 *   nothing, and is in an app's bundle only when the app imports it.
 */
import {
  camelize,
  computed,
  customRef,
  getCurrentInstance,
  h,
  inject,
  onActivated,
  onDeactivated,
  onMounted,
  onServerPrefetch,
  onUnmounted,
  shallowRef,
  ssrContextKey,
  type FunctionalComponent,
  type App,
  type ComputedRef,
  type InjectionKey,
  type Ref,
  type ShallowRef,
  type VNodeArrayChildren,
  type VNodeChild,
} from "vue";
import { createI18n as create, type I18n, type I18nOptions, type NsArg } from "@comvi/core";
import {
  core,
  N,
  type BareCall,
  type HookUndefined,
  type HookNs,
  type State,
  type BoundTFor,
  type NsName,
  type NsOf,
  type TComponentFor,
  type TFor,
  type UntypedT,
  named,
  reporter,
} from "@comvi/core/internal";

// Every report (the core's too) names the package the app installed.
/** This binding: its own errors name it (or the adapter built on it). */
const B = "@comvi/vue";
reporter(B);

declare const __DEV__: boolean;

declare module "@comvi/core" {
  /**
   * What a tag handler of a generated catalog (`{ link: Tag }`) receives: the tag's
   * children as ONE child — their text when they are all text (the usual
   * `<link>terms</link>`), else the list of their parts. `h("a", props, children)` takes
   * both.
   */
  interface TagChildren {
    vue: Children;
  }
}

/** A tag's children, or a rich message: text, or the list of its parts (strings and nodes). */
export type Children = string | VNodeArrayChildren;

/** The instance `createI18n` of `@comvi/vue` makes: core's, plus `install` for `app.use()`. */
export type VueI18n = I18n & { install(app: App): void };

/**
 * Per instance: its published state, the `locale` and `dir` slices of it, and its bound
 * `<T>` per namespace (prototype-free, so a namespace called `constructor` gets its own).
 */
type Cell = readonly [
  ShallowRef<State>,
  Ref<string>,
  ComputedRef<"ltr" | "rtl">,
  Record<string, FunctionalComponent>,
];

/** The injection key, and the key of the cell on an instance this binding made. */
const K: InjectionKey<I18n> = Symbol();
/** Instances installed into an app on a server (development check, one per request). */
const served = new WeakSet<I18n>();
/** Instances made without `timeZone` (development check: a server render needs one). */
const zoneless = new WeakSet<I18n>();

/**
 * Rich parts → one child: their text when every part is a string, else the parts (Vue renders
 * an array child as a fragment). Also the core's joiner, so a tag handler gets its children
 * as this one child.
 */
const node = (r: any): any => (r.every?.((x: unknown) => typeof x == "string") ? r.join("") : r);

/** The cell of an instance this binding made. */
export const cell = (i: I18n): Cell => (i as unknown as Record<symbol, Cell>)[K];

/** `t()` of `i` for namespace `ns`, against the state its cell holds (a reactive read). */
const tr = (i: I18n, ns?: string) => (k: string, p?: object) =>
  node(core(i).tr(cell(i)[0].value, k, p as never, ns, node));

/**
 * Creates the instance (core's `createI18n`, same options) and makes it a Vue plugin:
 * `createApp(App).use(i18n)`.
 */
export const createI18n = <const NS extends readonly string[] = readonly string[]>(
  options: I18nOptions & { namespaces?: { readonly [I in keyof NS]: NsName<NS[I]> } },
): VueI18n => {
  const i = create(options) as VueI18n;
  if (__DEV__ && !options.timeZone) zoneless.add(i);
  const x = core(i);
  const s = shallowRef(x.s());
  i.on(() => (s.value = x.s()));
  (i as unknown as Record<symbol, Cell>)[K] = [
    s,
    // The `locale` slice: re-renders its readers on a locale change only. A failed switch
    // is reported through `onError` (load_failed, invalid_locale) and keeps the old
    // locale; its readers re-render then too, so a `v-model` control shows the locale on
    // screen again instead of the one it asked for. A switch a newer one overtook re-renders
    // nothing. A `v-model` has nobody to hand the failure to: `setLocale()` returns it.
    ((l: ComputedRef<string>) =>
      customRef((track, trigger) => ({
        get: () => (track(), l.value),
        set: (v: string) => i.setLocale(v).then((f) => f && trigger()),
      })))(computed(() => s.value.locale)),
    computed(() => s.value.dir),
    N<FunctionalComponent>(),
  ];
  i.install = (app) => {
    // A server serves requests concurrently: one instance installed into two apps would
    // render one request in the locale another request switched to.
    if (__DEV__ && typeof document == "undefined") {
      if (served.has(i))
        throw Error(
          `[${named(B)}] an instance is installed into a second app on the server: create the i18n instance per request, in the function that creates the app`,
        );
      served.add(i);
    }
    app.provide(K, i);
    // `$t` renders without `use()`: it checks the zone of a server render itself. It reads
    // only (no lifecycle to hold in): the core warns in development about a namespace
    // nothing loads.
    app.config.globalProperties.$t = (
      __DEV__ ? (k: string, p?: object) => (zone(i), tr(i)(k, p)) : tr(i)
    ) as never;
  };
  return i;
};

/**
 * Development: a server render (renderToString provides its context) of an instance with
 * no zone throws, checked as the first component renders, not at handover() — a server and
 * a browser in different zones format the same date differently. An app that
 * runs in Node without a server render (a test, a script) needs no zone. Called in setup
 * or render, where `inject` reads the app's context.
 */
const zone = (i: I18n) => {
  if (zoneless.has(i) && inject(ssrContextKey, null))
    throw TypeError(
      `[${named(B)}] a server render needs the timeZone option: the server and the browser must format dates in one zone`,
    );
};

/** The instance of the app this component belongs to. */
export const use = (): I18n => {
  const i = inject(K);
  if (__DEV__) {
    if (!i) throw Error(`[${named(B)}] no app.use(i18n) above this component`);
    zone(i);
  }
  return i!;
};

/**
 * What a plain `{x}` prints as text (`String(value)`), or a list of them. A plain `{x}` is
 * always text: markup comes only from tags.
 */
type Text = string | number | bigint | boolean | Date | null | undefined;

/**
 * Params of a message in a project with no generated catalogs: a value printed as text or a
 * tag handler. A VNode is no param: `Hello, <strong>{name}</strong>!` with
 * `:components="{ strong: 'strong' }"` renders it. The handler member gives an inline
 * `(children) => h("a", children)` its argument type, so it needs no annotation. The handler
 * receives a string for text-only content and a list of children around nested tags, so one
 * annotated with a narrower type (`(c: string) => …`) is refused: it throws on nested markup.
 * `C` is `<T>`'s `components` map, a prop under the same index signature.
 */
export type UntypedParams<C = never> = Record<
  string,
  Text | readonly Text[] | ((children: Children) => unknown) | C
>;

/** What a slot of `<T>` named after a tag receives. */
export interface TagSlotProps {
  /**
   * The text of the tag's content, from the message before any nested handler runs
   * (`{{ children }}`). Nested markup is flattened to its text: render such a tag through
   * `components` or a handler attribute to keep the markup (development warns).
   */
  children: string;
}

/**
 * What renders a tag through `components`: an HTML tag name (`"strong"`), a Vue
 * component, or `{ component, props }` for one that needs props of its own (`{ component:
 * RouterLink, props: { to: "/terms" } }`); the tag's content is its default slot, so nested
 * tags render too. Typed `object` for a component, not Vue's `Component`: that union costs
 * vue-tsc ~10k instantiations per program for every `<T>` (measured by the types bench).
 */
export type TagComponent = string | object;

/**
 * `<T i18nKey ns? locale? markers? {...params}>`: typed by the generated catalogs when
 * declared. A tag's handler is a prop or a slot of the tag's name, so with generated
 * catalogs a `Tag` param is optional here.
 */
export type TComponent = [NsOf] extends [never]
  ? (
      props: {
        i18nKey: string;
        ns?: string;
        locale?: string;
        markers?: boolean;
        components?: Readonly<Record<string, TagComponent>>;
      } & UntypedParams<Readonly<Record<string, TagComponent>>>,
    ) => VNodeChild
  : // The typo guard of `t()` is in the shared core type: see TComponentFor.
    TComponentFor<VNodeChild, 1, Readonly<Record<string, TagComponent>>>;

/** `<T>` bound to namespace NS (from `useI18n(ns)`): typed by that namespace's keys. */
export type BoundT<NS extends string = "default"> = [NsOf] extends [never]
  ? (
      props: {
        i18nKey: string;
        locale?: string;
        markers?: boolean;
        ns?: never;
        components?: Readonly<Record<string, TagComponent>>;
      } & UntypedParams<Readonly<Record<string, TagComponent>>>,
    ) => VNodeChild
  : BoundTFor<NS, VNodeChild, 1, Readonly<Record<string, TagComponent>>>;

/** What `useI18n(ns)` returns. */
export interface UseI18n<NS extends string = "default"> {
  /**
   * `t()` against the instance's state; a template calling it re-renders on a new state. A
   * call whose params are all text returns a `string`; a rich message renders the list of
   * its parts (a render function's child; in a template use `<T>`), or a string when its
   * handlers returned text or the key is missing, so such a call is typed
   * `string | VNodeArrayChildren`, with or without generated catalogs.
   */
  readonly t: [NsOf] extends [never]
    ? UntypedT<VNodeArrayChildren, UntypedParams>
    : TFor<NS, VNodeArrayChildren>;
  /** `<T>` bound to this namespace; the same component for every caller. */
  readonly T: BoundT<NS>;
  /**
   * The locale on screen. Setting it switches (`setLocale`): the value stays the old one
   * until the new locale's catalogs are in, and stays the old one when the switch fails
   * (a `v-model` control shows it again). Re-renders only on a locale change.
   */
  readonly locale: Ref<string>;
  readonly dir: ComputedRef<"ltr" | "rtl">;
  /**
   * `useI18n(ns)`: a catalog of `ns` is usable for the locale on screen: its own, a parent's
   * (`pt` for `pt-BR`) or an allowed fallback locale's — inline, cached, handed over or
   * loaded; an empty one too. Keys are not promised: a key a catalog lacks is a plain missing
   * key. During a switch it is the locale still on screen that counts; after a failed load it
   * is true when a fallback locale's catalog is in. Not the same as the `i18n.ready` promise,
   * which settles when the loads in flight settle, failed ones too.
   * `useI18n()` (or `undefined`): true when this holds for `default` (the namespace its `t`
   * reads) AND every namespace of the `namespaces` option — not for `default` alone, so
   * `useI18n()` and `useI18n("default")` differ when the option names others. A usable catalog,
   * not every key. `isReady` and `isLoading` are never both true, so a positive test of either
   * can come first; `!isReady` alone is not "unavailable": it is true while loading too. Both
   * `false` means the text is unavailable and nothing is loading (a failed load, or no loader),
   * not necessarily an error: render the component's fallback content.
   */
  readonly isReady: ComputedRef<boolean>;
  /**
   * `!isReady && isFetching`: no usable catalog yet and one is loading, so render a placeholder
   * (`<Skeleton v-if="isLoading" />`). True at a first load, again at a retry through
   * `i18n.load(ns)`, and during a switch when no usable catalog is on screen; `false` during a
   * switch beside usable text, which stays on screen.
   */
  readonly isLoading: ComputedRef<boolean>;
  /**
   * `useI18n(ns)`: a catalog of `ns` is loading, for any locale (a switch in progress too, a
   * background load beside a usable catalog), or will load when the component holds the
   * namespace at mount (on a server, in setup). `false` once a load failed with nothing in
   * flight: with no usable catalog that is the "unavailable" state (`isReady` false too),
   * never an endless one; with a fallback locale's catalog in, `isReady` is true.
   * Outside a component (nothing holds), and once the component released it (unmount,
   * `KeepAlive` deactivation), it is a load in flight only. For a busy indicator beside the
   * text, or to wait before rendering (`if (isFetching.value) await i18n.load(ns)`); the
   * placeholder branch is `isLoading`.
   * `useI18n()` (or `undefined`): true when this holds for `default` or SOME namespace of the
   * `namespaces` option; a namespace outside them changes nothing.
   */
  readonly isFetching: ComputedRef<boolean>;
  /**
   * `useI18n(ns)`: text of `ns` renders, but from a fallback locale's catalog alone: no
   * catalog of the locale's own chain (the locale and its parents, `pt` for `pt-BR`) is in
   * place — it failed to load, does not exist, or is still loading.
   * `isFallback.value && !isFetching.value`: it failed or does not exist, and, when a
   * loader is configured, `i18n.load(ns)` retries.
   * `false` when nothing is usable (`isReady` is `false` then), when a parent's catalog is in,
   * with no fallback locale, and when the fallback locale is the locale or one of its parents.
   * Per catalog, not per key: an own catalog that lacks a key still falls back for that key,
   * with `isFallback` false.
   * `useI18n()` (or `undefined`): true when this holds for `default` or SOME namespace of the
   * `namespaces` option, each on its own: it can be true while another of them has no usable
   * catalog yet (`isReady` false, `isLoading` true while that one loads).
   */
  readonly isFallback: ComputedRef<boolean>;
  /**
   * The instance's `setLocale()`: resolves `undefined`, or an `Error` (the old locale stays)
   * when this is still the latest valid call and the locale's catalogs failed in every namespace it
   * awaited, with no catalog for the locale or its parents in any of them; a `RangeError` for an
   * invalid locale tag. A call overtaken by a later `setLocale()` resolves `undefined`. With no
   * loader nothing fails.
   */
  readonly setLocale: (locale: string) => Promise<Error | undefined>;
  /**
   * `i18n.has()` in this hook's namespace unless `ns` names another. `has(key)` agrees with
   * what `t` renders; `fallback: false` checks the exact locale only.
   */
  readonly has: I18n["has"];
  readonly i18n: I18n;
}

/** Development: (key, tag) pairs whose slot got markup, warned once each. */
const flat = new Set<string>();

/**
 * Renders message `i18nKey` of the attributes, the attributes as params, in namespace `ns`.
 * A tag renders through, in this order: an attribute of its name (a handler), its entry in
 * `components`, a slot of its name; an attribute that is `undefined` leaves the tag to the
 * next. An attribute arrives as the template spells it (`i18n-key`, `first-name`):
 * camelized, as Vue camelizes props, so `:first-name` is `{firstName}` — the name vue-tsc
 * checks.
 */
export const render = (
  i: I18n,
  ns: unknown,
  attrs: Record<string, any>,
  slots: Record<string, any>,
) => {
  // Prototype-free: a slot named `constructor` is a handler, no inherited member.
  const q: Record<string, any> = N();
  const m = attrs.components;
  for (const k in slots)
    // `c`: the tag's content as rendered (nested handlers ran); `x`: its text, from the
    // message with no handler run — the core's second argument to a handler that declares
    // one, built before the content (so before any nested handler runs).
    q[k] = (c: Children, x: unknown) => {
      // Development: the slot gets text, so the markup of a nested tag is lost.
      if (__DEV__ && typeof c != "string" && !flat.has(q.i18nKey + "\0" + k)) {
        flat.add(q.i18nKey + "\0" + k);
        console.warn(
          `[${named(B)}] <${k}> in "${q.i18nKey}" holds markup, but its slot's \`children\` is the text only. Render <${k}> through \`components\` (or a handler attribute) to keep the markup`,
        );
      }
      // The text of the tag's content: a plain {x} is always text, so it is a string.
      return slots[k]({ children: x as string });
    };
  for (const k in m) {
    // A tag name, a component, or `{ component, props }`: an element takes the
    // content as its children, a component as its default slot. An entry that is
    // `undefined` leaves the tag to its slot. An element is never given a function: Vue
    // 3.5.0 (the peer floor) reads one as slots, which an element does not render.
    const e = m[k];
    const t = e && (e.component || e);
    if (e) q[k] = (c: Children) => h(t, e.component && e.props, typeof t == "string" ? c : () => c);
  }
  // Both spellings: a message may name `{first-name}` (as written) or `{firstName}`. A param
  // passed in its own camelized spelling keeps its value.
  for (const k in attrs)
    if (attrs[k] !== undefined) {
      q[k] = attrs[k];
      if (!(camelize(k) in attrs)) q[camelize(k)] = attrs[k];
    }
  // `ns`, `locale` and `markers` are attributes too: the core reads them off the params as
  // per-call options. The caller's namespace is set last: a bound `<T>`'s wins over an
  // `ns` attribute (one an untyped project can pass).
  q.ns = ns;
  return tr(i, ns as string)(q.i18nKey, q);
};

/** Development: (key, ns, bound namespace) triples an `ns` prop on a bound `<T>` was warned of. */
const boundWarned = /* @__PURE__ */ new Set<string>();
/** Development: an `ns` prop on the `<T>` of `useI18n(n)` is overridden by `n`; say so once. */
const boundNs = (n: string, key: unknown, ns: unknown) => {
  const k = `${key}\0${ns}\0${n}`;
  if (ns === undefined || boundWarned.has(k)) return;
  boundWarned.add(k);
  console.warn(
    `[${named(B)}] ns="${ns}" on the bound <T> of useI18n("${n}") is ignored: it reads "${n}". To read "${ns}", use the exported <T> or useI18n("${ns}")`,
  );
};

/**
 * The i18n of the app (`app.use(i18n)`). `ns` (default `default`) is the namespace of `t`
 * and `T`, and of the three flags when given: with no `ns` they read `default` and every
 * namespace of the `namespaces` option (a server render waits for them too), so `useI18n()` is
 * not `useI18n("default")` there. The component holds it from mount to unmount (`KeepAlive`: while active; a
 * component hidden by `v-show` or CSS still holds it): while held it loads for the locale on
 * screen and for every locale `setLocale()` switches to; with no consumer left it stays
 * cached but a switch does not load it. On a server it is held for the request and loaded
 * before the component renders. A failed load of it is not asked again by a remount —
 * `i18n.load(ns)` retries. Outside a component (a store, a router guard) it holds nothing:
 * call `i18n.load(ns)` there, or name the namespace in the `namespaces` option.
 */
export const useI18n: {
  // No namespace: `default`. A bare call errs where the generated catalogs declare no `default`.
  (this: BareCall<'no default namespace: call useI18n("<namespace>")'>): UseI18n;
  // A declared namespace (`undefined` reads `default`): the type argument is the value's own, so
  // it cannot promise another namespace than the one read. A wrapper forwards a namespace typed
  // `N extends NsArg<string>`.
  <A extends NsArg<string> | HookUndefined>(
    ...ns: [NsOf] extends [never] ? [ns?: A] : [ns: A]
  ): UseI18n<HookNs<A>>;
} = <NS extends string = "default">(ns?: NsArg<NS>): UseI18n<NS> => {
  const i = use();
  const [s, locale, dir, Ts] = cell(i);
  const n = ns || "default";
  const x = core(i);
  /** This component's release while it holds `n` (one hold: mount + first activation). */
  let r: (() => void) | 0 = 0;
  /**
   * 0 once released (unmount, `KeepAlive` deactivation): `isFetching` is then a load in flight
   * only, as outside a component — no hold of this one will load `n`, so it is not loading
   * forever (a result kept after the unmount, a deactivated component's watcher). Before the
   * first hold it is what the hold will load; an activation's hold loads what is missing, so
   * its flight is the loading.
   */
  let u = 1;
  const on = () => (r ||= x.h(n));
  const off = () => ((u = 0), r && (r(), (r = 0)));
  // The flags' namespaces: `ns`, or with no argument `default` (what its `t` reads) and the
  // `namespaces` option's (duplicates change nothing in `every` / `some`).
  const a = [n, ...((ns === undefined && x.o.namespaces) || [])];
  const isFetching = computed(() => a.some((m) => x.w(s.value, m, !g || !u)));
  // Until the hold at mount, what the hold will load is loading already: no frame that
  // says "unavailable", no `missing_key`.
  const isReady = computed(() => a.every((m) => x.r(s.value, m)));
  // Outside a component (a store, a router guard, `app.runWithContext()`) there is no
  // lifecycle to release in: nothing is held there and no hook is registered (Vue warns about
  // one with no component); its reads are not a declared need and `isFetching` is a load in
  // flight only — `i18n.load(ns)` or the `namespaces` option loads it.
  const g = getCurrentInstance();
  if (g) {
    // Development: until the mount (an async sibling in `Suspense` may delay it), reads of
    // `n` are not idle ones.
    // Only the core's development build defines `p`: a development binding may run on the
    // production core (a dev server that processes the binding and leaves the core external).
    if (__DEV__) x.p?.(n);
    // In a server render (its context is provided) the request's instance holds it at once
    // (a server never unmounts: the instance dies with the request), so `handover()` carries
    // it even when its catalog was in place (inline); the render waits only while it loads —
    // a namespace in place costs it no async step.
    if (inject(ssrContextKey, null)) {
      on();
      // The render waits while what its flags cover loads (`a` holds `n`): else a no-argument
      // `useI18n()` renders the loading branch the browser, handed the catalog, does not. Only
      // for those: a load of another namespace in flight (a prefetch) never holds the page.
      if (isFetching.value)
        onServerPrefetch(
          () =>
            new Promise<void>((y) => {
              // A pending switch too (`x.t()`): else the page ends in a language the instance
              // leaves. It decides a few microtasks after its last load, so only the wait for
              // the loads asks what is in flight: `destroy()` tells no subscriber, and the render
              // also ends once nothing loads at all.
              const d = i.on(() => x.t() || isFetching.value || r());
              const r = (): unknown =>
                x.t() || (isFetching.value && x.s().ld.length) ? i.ready.then(r) : (d(), y());
              r();
            }),
        );
    }
    onMounted(on);
    onActivated(on);
    onDeactivated(off);
    onUnmounted(off);
  }
  return {
    t: tr(i, n) as UseI18n<NS>["t"],
    // Functional, one per instance and namespace: with no declared props every
    // attribute is a prop of it, so every one reaches the params and none falls through —
    // the exported `<T>`'s policy (`inheritAttrs: false`). It reads the namespace this
    // `useI18n(ns)` holds.
    T: (Ts[n] ||= (p, { slots }) => {
      if (__DEV__) {
        const a = p as Record<string, unknown>;
        boundNs(n, a.i18nKey ?? a["i18n-key"], a.ns);
      }
      return render(i, n, p, slots);
    }) as unknown as BoundT<NS>,
    locale,
    dir,
    isReady,
    isLoading: computed(() => !isReady.value && isFetching.value),
    isFetching,
    isFallback: computed(() => a.some((m) => x.r(s.value, m) > 1)),
    setLocale: i.setLocale,
    has: x.has(() => s.value, n),
    i18n: i,
  };
};
