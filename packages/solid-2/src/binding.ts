/**
 * The Solid 2 binding over the 0.8 core (mirrors `@comvi/solid`, the Solid 1 one).
 *
 * - ONE signal per provider, fed by the instance's published state. Readers take a SLICE:
 *   `locale` and `dir` are memos that re-run on a change of their value only, `t()` reads the
 *   whole state (a new snapshot re-runs what called it: the accepted compromise). Solid 2
 *   applies a write on the next microtask, so a reader sees a published change then.
 * - `loading` gates the FIRST paint of an instance only, on the core's `isReady`, never on a
 *   server or in a hydration; after that the children stay mounted.
 * - `useI18n(ns)` holds `ns` from its mount to its cleanup; `t()` and `<T>` read only.
 *   On a server it holds at once, per request (no mount there). There every reader (`t()`, the
 *   flags, `<T>`) that meets a load of its namespace in flight suspends the nearest
 *   `<Loading>`, so it is the read that waits: siblings still start their loads together.
 * - Solid 2 numbers hydration keys by owner, so both sides create the same memos; the ones
 *   only the browser creates are `transparent` (they take no key).
 * - `<T>` re-renders only on a state that can change its message: a render makes new nodes.
 * - No JSX in here: the source compiles to `createComponent` calls, so one build serves the
 *   browser and the server.
 */
import {
  createComponent,
  createContext,
  createMemo,
  createSignal,
  isHydrating,
  NotReadyError,
  onCleanup,
  onSettled,
  Show,
  untrack,
  useContext,
  type Accessor,
  type Component,
  type Element,
} from "solid-js";
import { dynamic, isServer } from "@solidjs/web";
import type { I18n, NsArg } from "@comvi/core";
import {
  core,
  loading,
  N,
  type BareCall,
  type HookUndefined,
  type HookNs,
  type State,
  type BoundTFor,
  type NsOf,
  type TComponentFor,
  type TFor,
  type UntypedT,
  named,
  reporter,
} from "@comvi/core/internal";

// Every report (the core's too) names the package the app installed.
/** This binding: its own errors name it (or the adapter built on it). */
const B = "@comvi/solid-2";
reporter(B);

declare const __DEV__: boolean;

declare module "@comvi/core" {
  /** A tag handler of a generated catalog (`{ link: Tag }`) receives its children as JSX. */
  interface TagChildren {
    solid: Element;
  }
}

export interface I18nProviderProps {
  /** Read once: a provider serves one instance. On a server, one per request. */
  i18n: I18n;
  /**
   * Rendered instead of the children for the instance's first paint while a namespace is
   * loading with no catalog usable for the locale on screen (`isReady`), and while a switch a
   * plugin started at creation (`detect()`) is pending. After that the children
   * stay mounted: a lazy namespace shows through `useI18n(ns).isReady` / `isFetching`, a switch
   * keeps the old locale until the new one lands. A lazy namespace that a child's `useI18n(ns)`
   * holds at its mount loads after that paint, so that component shows its own placeholder.
   */
  loading?: Element;
  children?: Element;
}

/** What a provider gives its subtree: the instance, its state, the locale and dir slices. */
export type Ctx = readonly [I18n, Accessor<State>, Accessor<string>, Accessor<"ltr" | "rtl">];

// `null` by default: with no provider, `useContext` returns it and the check below throws the
// binding's own message.
const C = createContext<Ctx | null>(null);

/** The context of the nearest provider. */
export const useCtx = (): Ctx => {
  const c = useContext(C);
  // Production fails with one stable, searchable error (no development text shipped), never
  // a `TypeError` of the destructuring that follows.
  if (!c)
    throw Error(
      `[${named(B)}] ${__DEV__ ? "no <I18nProvider> above this component" : "no provider (no_provider)"}`,
    );
  return c;
};

/** A server's waits: per instance, a namespace to what resumes each of its readers. */
const waits = new WeakMap<I18n, Record<string, Set<() => void>>>();
/** Development: the locale changes ("from to") reported below, once each. */
const moved = /* @__PURE__ */ new Set<string>();

/**
 * Resolves when no load of `n` is in flight, or with the reader's owner: a render that is over
 * leaves nothing on the instance. A switch publishes states with no load of `n` before it starts
 * the target's and before it changes the locale; a pending switch (`Core.t`) and a held namespace
 * the current chain lacks are awaited through them, or the page would end in a language the
 * instance leaves, and a second pass would ask for the aborted catalog again. `i.ready` is
 * here for a `destroy()`, which tells no listener.
 */
const landed = (i: I18n, n: string): Promise<void> => {
  const x = core(i);
  let m = waits.get(i);
  if (!m) waits.set(i, (m = N<Set<() => void>>()));
  let r = m[n];
  if (!r) {
    r = m[n] = new Set();
    const l = i.locale;
    const busy = () => x.w(x.s(), n, !x.k[n]) || x.t();
    const end = () => {
      off();
      delete m[n];
      if (__DEV__ && i.locale != l && !moved.has(l + " " + i.locale)) {
        moved.add(l + " " + i.locale);
        console.warn(
          `[${named(B)}] the locale changed from "${l}" to "${i.locale}" while a server render was waiting: what it had already rendered stays in "${l}". Set the locale before the render, on an instance made for the request`,
        );
      }
      r!.forEach((y) => y());
    };
    const off = i.on(() => busy() || end());
    const follow = (): unknown =>
      m[n] == r && (busy() && x.s().ld.length ? i.ready.then(follow) : end());
    void i.ready.then(follow);
  }
  return new Promise<void>((y) => {
    r.add(y);
    onCleanup(() => (r.delete(y), y()));
  });
};

/**
 * A load of `n` is in flight; or `n` is held and has nothing usable while a switch is pending: its
 * target's catalog may be in place, with nothing of `n` to load. Nothing in flight at all is a
 * destroyed instance, whose switch never ends.
 */
const due = (i: I18n, n: string, x = core(i)) =>
  loading(x.s(), n) || (x.t() && x.s().ld.length && !x.r(x.s(), n) && x.w(x.s(), n, !x.k[n]));

/** On a server, suspends the reader while `n` is due. */
const wait = (i: I18n, n: string): void => {
  if (isServer && (waits.get(i)?.[n] || due(i, n))) throw new NotReadyError(landed(i, n));
};
/**
 * Holds a stream's first flush until the namespaces `a()` land, so the document has their text
 * and `handover()` their catalogs. Nobody reads the memo. It takes a hydration key, so both sides
 * create it.
 */
const defer = (i: I18n, a: () => string[]) =>
  createMemo<unknown>(
    () => {
      const m = isServer ? a().filter((n) => due(i, n)) : [];
      return m.length ? Promise.all(m.map((n) => landed(i, n))).then(() => {}) : undefined;
    },
    { deferStream: true },
  );
/** The namespace of a `t()` or `has()` call: an own `ns` of its options, as in the core. */
const nsOf = (o: object | undefined, n: string): string =>
  (isServer && o && Object.hasOwn(o, "ns") && (o as { ns?: string }).ns) || n;

/** Instances whose subtree has painted: `loading` gates the first paint only. */
const painted = new WeakSet<I18n>();

/** Makes `i18n` the instance of its subtree, re-running what reads it on a published change. */
export const I18nProvider = (p: I18nProviderProps): Element => {
  // Read once, on purpose: a reactive `i18n` prop does not swap the instance.
  const i = untrack(() => p.i18n);
  const x = core(i);
  let s: Accessor<State> = x.s;
  // A server renders once per pass, from the instance's state as it is then.
  let slice = <T>(f: () => T): Accessor<T> => f;
  if (!isServer) {
    // `ownedWrite`: a component body may call `i18n.load()`, which publishes at once.
    const [state, set] = createSignal(x.s(), { ownedWrite: true });
    onCleanup(i.on(() => set(x.s())));
    s = state;
    slice = (f) => createMemo(f, { transparent: true });
  }
  // Never gated in a hydration: it renders what the server rendered, the children. Gated
  // while a namespace loads with no catalog usable for the locale on screen, and while a switch
  // a plugin started at creation (`detect()`) is pending (`x.g`).
  const open = isServer || isHydrating();
  const busy = slice(() => {
    const v = s();
    return !open && (x.g > 0 || v.ld.some((k) => !x.r(v, k.split("\0")[1]!)));
  });
  return createComponent(C, {
    value: [i, s, slice(() => s().locale), slice(() => s().dir)],
    get children() {
      // Reading `loading` creates it: so only while the gate would shut, and here, under the
      // context, where its `useI18n()` finds the instance. `undefined` is no gate. Painted, it
      // reads nothing: no later `loading` or load shuts it again.
      const f = slice(() => {
        const l = !painted.has(i) && busy() ? p.loading : undefined;
        if (l === undefined) painted.add(i);
        return l;
      });
      return createComponent(Show as Component<any>, {
        get when() {
          return f() === undefined;
        },
        get fallback() {
          return f();
        },
        get children() {
          return p.children;
        },
      });
    },
  });
};

/**
 * What a plain `{x}` prints as text (`String(value)`), or a list of them. A plain `{x}` is
 * always text: markup comes only from tags.
 */
type Text = string | number | bigint | boolean | Date | null | undefined;

/**
 * Params of a message in a project with no generated catalogs: a value printed as text or a
 * tag handler. A JSX element is no param: `Hello, <strong>{name}</strong>!` with
 * `components={{ strong: "strong" }}` renders it. The handler member gives an inline
 * `(chunks) => <a>{chunks}</a>` its argument type, so it needs no annotation. The handler
 * receives the tag's content as JSX (a list of parts), so one annotated with a narrower type
 * (`(c: string) => …`) is refused: it would throw at run time.
 * `C` is `<T>`'s `components` map, a prop under the same index signature.
 */
export type UntypedParams<C = never> = Record<
  string,
  Text | readonly Text[] | ((chunks: Element) => unknown) | C
>;

/**
 * What renders a tag through `components`: an HTML tag name (`"strong"`), a component,
 * or `{ component, props }` for one that needs props of its own
 * (`{ component: "a", props: { href: "/terms" } }`); the tag's content is its `children`.
 */
export type TagComponent =
  | string
  | Component<any>
  | { component: string | Component<any>; props?: Readonly<Record<string, unknown>> };

/**
 * `<T i18nKey ns? locale? markers? components? {...params}>`: typed by the generated catalogs
 * when declared. A tag param is required unless `components` is passed.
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
    ) => Element
  : TComponentFor<Element, 2, Readonly<Record<string, TagComponent>>>;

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
    ) => Element
  : BoundTFor<NS, Element, 2, Readonly<Record<string, TagComponent>>>;

/** What `useI18n(ns)` returns. */
export interface UseI18n<NS extends string = "default"> {
  /**
   * `t()` against the state; a JSX expression, memo or effect calling it re-runs on a new state.
   * A call whose params are all text returns a `string`; a rich message returns its parts (a
   * JSX child), or a string when its handlers returned text or the key is missing.
   */
  readonly t: [NsOf] extends [never] ? UntypedT<Element, UntypedParams> : TFor<NS, Element>;
  /** `<T>` bound to this namespace; the same component for every caller. */
  readonly T: BoundT<NS>;
  /** The locale on screen. Re-runs its readers on a locale change only. */
  readonly locale: Accessor<string>;
  readonly dir: Accessor<"ltr" | "rtl">;
  /**
   * `useI18n(ns)`: a catalog of `ns` is usable for the locale on screen: its own, a parent's (`pt`
   * for `pt-BR`) or an allowed fallback locale's — inline, cached, handed over or loaded; an
   * empty one too. During a switch it is the locale still on screen that counts; after a failed
   * load it is true when a fallback locale's catalog is in.
   * `useI18n()` (or `undefined`): true when this holds for `default` (the namespace its `t`
   * reads) AND every namespace of the `namespaces` option — not for `default` alone, so
   * `useI18n()` and `useI18n("default")` differ when the option names others. A usable catalog,
   * not every key. `isReady()` and `isLoading()` are never both true, so a positive test of
   * either can come first; `!isReady()` alone is not "unavailable": it is true while loading
   * too. Both `false` means the text is unavailable and nothing is loading (a failed load, or no
   * loader), not necessarily an error: render the component's fallback content.
   */
  readonly isReady: Accessor<boolean>;
  /**
   * `!isReady() && isFetching()`: no usable catalog yet and one is loading, so render a
   * placeholder (`<Show when={!isLoading()} fallback={<Skeleton />}>`). True at a first load,
   * again at a retry through `i18n.load(ns)`, and during a switch when no usable catalog is on
   * screen; `false` during a switch beside usable text, which stays on screen.
   */
  readonly isLoading: Accessor<boolean>;
  /**
   * `useI18n(ns)`: a catalog of `ns` is loading, for any locale, or will load when this component
   * holds it at mount. `false` once a load failed with nothing in flight: with no usable
   * catalog that is the "unavailable" state (`isReady` false too), never an endless one. For a
   * busy indicator beside the text, or to wait before rendering
   * (`if (isFetching()) await i18n.load(ns)`); the placeholder branch is `isLoading`.
   * `useI18n()` (or `undefined`): true when this holds for `default` or SOME namespace of the
   * `namespaces` option; a namespace outside them changes nothing.
   */
  readonly isFetching: Accessor<boolean>;
  /**
   * `useI18n(ns)`: text of `ns` renders, but from a fallback locale's catalog alone: no
   * catalog of the locale's own chain (the locale and its parents, `pt` for `pt-BR`) is in
   * place — it failed to load, does not exist, or is still loading.
   * `isFallback() && !isFetching()`: it failed or does not exist, and, when a loader is
   * configured, `i18n.load(ns)` retries.
   * `false` when nothing is usable (`isReady` is `false` then), when a parent's catalog is in,
   * with no fallback locale, and when the fallback locale is the locale or one of its parents.
   * Per catalog, not per key: an own catalog that lacks a key still falls back for that key,
   * with `isFallback` false.
   * `useI18n()` (or `undefined`): true when this holds for `default` or SOME namespace of the
   * `namespaces` option, each on its own: it can be true while another of them has no usable
   * catalog yet (`isReady` false, `isLoading` true while that one loads).
   */
  readonly isFallback: Accessor<boolean>;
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

/**
 * `<T>`'s body: reads the message, never loads. A memo, so a handler's nodes have one
 * owner and go with the next render. `n`: the namespace of a bound `<T>`, which wins over an
 * `ns` prop.
 */
export const read = (p: Record<string, any>, n?: string): Element => {
  const [i, s] = useCtx();
  const x = core(i);
  let ns: string;
  // The hook that made a bound `<T>` defers for it.
  if (!n) defer(i, () => [p.ns || "default"]);
  // Solid has no reconciler: a render makes new nodes, so a state that cannot change this message
  // (a hold, another namespace's load) must not re-render it, or a link or a nested component
  // would be replaced under the user. What the message reads: the locale, its namespace's
  // catalogs, the editor's hook, and whether its namespace is loading (a
  // failed load makes a missing key report).
  const v = createMemo(() => ((ns = n || p.ns || "default"), wait(i, ns), s()), {
    equals: (a, b) =>
      !!a &&
      a.locale == b.locale &&
      a.c[ns] == b.c[ns] &&
      a.mk == b.mk &&
      loading(a, ns) == loading(b, ns),
  });
  return createMemo(() => {
    // Prototype-free: a tag called `constructor` has no inherited handler. Copying reads every
    // prop, so a change of any one re-renders. The props are the params: `ns`, `locale` and
    // `markers` are per-call options the core reads off them.
    const q: Record<string, any> = N(p);
    const m = q.components;
    for (const k in m) {
      // A tag name, a component, or `{ component, props }`; an entry that is `undefined`
      // leaves the tag to be rendered as text. An empty tag passes no children.
      const e = m[k];
      if (q[k] === undefined && e)
        q[k] = (c: unknown[]) =>
          createComponent(
            dynamic(() => e.component || e, { static: true }),
            {
              ...e.props,
              ...(c.length && { children: c }),
            },
          );
    }
    if (n) q.ns = n;
    return x.tr(v(), q.i18nKey, q, q.ns) as Element;
  }) as unknown as Element;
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

/** Bound `<T>` per namespace; prototype-free, so a namespace called `constructor` gets its own. */
const Ts = N<(p: object) => Element>();
/** Made here, not in `useI18n`: the cache outlives a request and must keep nothing of it. */
const bound = (n: string) => (q: { i18nKey?: unknown; ns?: unknown }) => {
  if (__DEV__) untrack(() => boundNs(n, q.i18nKey, q.ns));
  return read(q, n);
};

/**
 * The i18n of the nearest `<I18nProvider>`. `ns` (default `default`) is the namespace of `t` and
 * `T`, and of the three flags when given: with no `ns` they read `default` and every
 * namespace of the `namespaces` option (a server render waits for them too), so `useI18n()` is
 * not `useI18n("default")` there. The component holds it from its mount to its cleanup: while
 * held it loads for the locale on screen and for every locale `setLocale()` switches to; with no
 * consumer left it stays cached but a switch does not load it. A failed load of it is not asked
 * again by a remount — `i18n.load(ns)` retries.
 * On a server it is held for the render, and a read of `t`, `T` or a flag suspends the nearest
 * `<Loading>` while the namespace loads. Read them in the JSX, not in the component's body: a
 * suspended body starts nothing that comes after it, and a stream may flush the fallback.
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
  const [i, s, locale, dir] = useCtx();
  const x = core(i);
  const n = ns || "default";
  // Development: until the mount, reads of `n` are not idle ones.
  // Only the core's development build defines `p`: a development binding may run on the
  // production core (a dev server that processes the binding and leaves the core external).
  if (__DEV__) x.p?.(n);
  // Once released, `isFetching` is a load in flight only: no hold of this one will load `n`, so a
  // result kept after the cleanup is not loading forever. On a server the hold has started it.
  let u: unknown = isServer;
  // The flags' namespaces: `ns`, or with no argument `default` (what its `t` reads) and the
  // `namespaces` option's (duplicates change nothing in `every` / `some`).
  const a = [n, ...((ns === undefined && x.o.namespaces) || [])];
  const all = () => a.forEach((m) => wait(i, m));
  const isFetching = () => (all(), a.some((m) => x.w(s(), m, u)));
  // Until the hold at mount, what the hold will load is loading already: no frame that says
  // "unavailable", no `missing_key`.
  const isReady = () => (all(), a.every((m) => x.r(s(), m)));
  if (isServer) onCleanup(x.h(n));
  defer(i, () => a);
  const has = x.has(s, n);
  onCleanup(() => (u = 1));
  onSettled(() => x.h(n));
  return {
    t: ((k: string, p?: Record<string, unknown>) => (
      wait(i, nsOf(p, n)),
      x.tr(s(), k, p, n)
    )) as UseI18n<NS>["t"],
    T: (Ts[n] ||= bound(n)) as BoundT<NS>,
    locale,
    dir,
    isReady,
    isLoading: () => !isReady() && isFetching(),
    isFetching,
    isFallback: () => (all(), a.some((m) => x.r(s(), m) > 1)),
    setLocale: i.setLocale,
    has: ((k, o) => (wait(i, nsOf(o, n)), has(k, o))) as I18n["has"],
    i18n: i,
  };
};
