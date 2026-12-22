/**
 * The React binding over the 0.8 core (the commit model).
 *
 * - ONE subscription per provider: `useSyncExternalStore` on the instance's published
 *   state. Hooks read a SLICE of what the provider renders: `useI18n()` the whole state
 *   (a new snapshot re-renders it — the accepted compromise), `useLocale()` only
 *   the locale (a namespace load re-renders nothing that reads it). The context value is
 *   memoized on (instance, state): a provider re-rendered by its parent re-renders no
 *   consumer.
 * - `loading` / `suspense` gate the FIRST paint of an instance only, and only while a
 *   namespace with a load in flight is not ready (the core's `isReady`: no catalog of the
 *   locale on screen, a parent or a fallback locale): once its subtree has rendered, a lazy
 *   namespace, a retry or a switch never unmounts it.
 * - `useI18n(ns)` holds `ns` from its commit to its cleanup (an effect: a render React
 *   abandons holds nothing, Strict Mode's second setup is counted right); `t()` and `<T>`
 *   read only.
 * - `<I18nHandover>` (handover.ts) renders its subtree from a render-local `view()` and
 *   publishes at commit.
 * - Fixed hook order in every component; nothing publishes during render.
 */
import {
  createContext,
  createElement,
  Fragment,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
  type ComponentType,
  type Context,
  type ReactElement,
  type ReactNode,
} from "react";
import type { I18n, NsArg } from "@comvi/core";
import {
  components,
  core,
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
const B = "@comvi/react";
reporter(B);

declare const __DEV__: boolean;

declare module "@comvi/core" {
  /**
   * A tag handler of a generated catalog (`{ link: Tag }`) receives ONE React node: the
   * binding joins the children into a Fragment. Registered here, so an inline
   * `(chunks) => <a>{chunks}</a>` needs no annotation.
   */
  interface TagChildren {
    react: ReactNode;
  }
}

export interface I18nProviderProps {
  i18n: I18n;
  /**
   * Rendered instead of the children for the instance's first paint while a namespace is
   * loading with no catalog usable for the locale on screen — its own, a parent's or an
   * allowed fallback locale's (`isReady`); a catalog of another locale does not count.
   * Inline catalogs of the chain, a fallback locale's catalog or a server payload the
   * instance was created from open it. A switch a plugin started at creation (`detect()`) holds
   * it too until the detected locale lands or fails, so the first paint is in that locale.
   * After that the children stay mounted: a lazy namespace shows through
   * `useI18n(ns).isReady` / `isFetching`, a switch keeps the old locale until the new one
   * lands. Only a load in flight at the first paint gates it: a lazy namespace that a child's
   * `useI18n(ns)` holds at its commit loads after that paint, so that component shows its own
   * placeholder through `isReady` / `isFetching`.
   * The children do not render while it shows, so an `<I18nHandover>` among them waits too on
   * a client render (a hydration is never gated): give the instance its data first
   * (`createI18n({ ...options, ...payload })`).
   */
  loading?: ReactNode;
  /**
   * Suspend instead (throw `i18n.ready` to the nearest `<Suspense>`) where `loading` would
   * render. `ready` is one promise per set of loads, so a re-render while
   * they are in flight does not suspend again; after the first paint nothing suspends.
   */
  suspense?: boolean;
  children?: ReactNode;
}

/**
 * What a provider gives its subtree: the instance, the state its render shows and, below an
 * `<I18nHandover>`, that handover's commit (a nested handover runs it before its own, so the
 * inner payload wins when both arrive in one commit) and the payloads the handovers of that
 * chain committed in the current commit (the outermost one's switch honours their `null`s).
 */
export type Ctx = readonly [I18n, State, (() => void)?, object[]?];

// No provider: `0` (development checks it; production trusts the setup).
const C = createContext<Ctx>(0 as never);
const L = createContext("");

/**
 * Development: ONE context shared by every copy of this module loaded in the page, which every
 * copy's provider sets. Two copies of `@comvi/react` (two versions installed side by side)
 * have two contexts: a hook of one copy under the provider of the other sees none of its own
 * above it, but sees this one, which tells that from a missing provider. One context, not a
 * list of every copy's: a module evaluated again (HMR) adds nothing.
 *
 * The value under this key is a contract between VERSIONS of the binding (two copies are
 * usually two versions): its shape — a React context of `boolean`, provided `true` — is FROZEN.
 * A different shape takes a different key, named after it, as this one is (an unreleased
 * generation kept an array under `Symbol.for("@comvi/react")`).
 */
const anyCopy: Context<boolean> = __DEV__
  ? ((globalThis as any)[Symbol.for("@comvi/react.anyCopy:context")] ||= createContext(false))
  : (0 as never);

/**
 * Development: a hook with no provider of its own copy above — no `<I18nProvider>`, or two
 * copies of the binding — throws saying which. Production throws one stable error that names
 * both causes ({@link useCtx}).
 */
const none = (): never => {
  throw Error(
    // Read only on the way to the throw: a render that throws keeps no hook state.
    useContext(anyCopy)
      ? `[${named(B)}] two copies of @comvi/react are loaded: the <I18nProvider> above comes from one and this component from the other, so it finds no provider. Install one version (\`npm ls @comvi/react\`); in a Next.js app import everything from @comvi/next`
      : `[${named(B)}] no <I18nProvider> above this component`,
  );
};

/**
 * Rich parts → one node: a Fragment with the parts as varargs (no keys, no cloneElement).
 * Also the core's joiner, so a tag handler gets its children as this one node.
 */
const node = (r: any): any => (r.map ? createElement(Fragment, null, ...(r as ReactNode[])) : r);

export const provide = (v: Ctx, children: ReactNode) => {
  const tree = createElement(
    C.Provider,
    { value: v },
    createElement(L.Provider, { value: v[1].locale }, children),
  );
  return __DEV__ ? createElement(anyCopy.Provider, { value: true }, tree) : tree;
};

/** The context of the nearest provider (`<I18nHandover>` reads it). */
export const useCtx = (): Ctx => {
  const c = useContext(C);
  // Production cannot tell the two apart (the check that can is not shipped), but fails with
  // one stable, searchable error, never React's `TypeError: c is not iterable`.
  if (!c) {
    if (__DEV__) none();
    throw Error(`[${named(B)}] two copies? (no_provider)`);
  }
  return c;
};

/**
 * The nearest provider's instance and the locale its render shows, or `undefined` with no
 * provider of this copy above. Never throws: `@comvi/next`'s server boundary reads it to join
 * an ancestor's instance instead of creating one (`@comvi/react/internal`).
 */
export const useOuterI18n = (): readonly [I18n, string] | undefined => {
  const c = useContext(C);
  return c ? [c[0], c[1].locale] : undefined;
};

/** Instances whose subtree has painted: `loading` / `suspense` gate the first paint only. */
const painted = new WeakSet<I18n>();

/** Makes `i18n` the instance of its subtree and re-renders it on every published change. */
export const I18nProvider = ({
  i18n: i,
  children,
  // No `loading`: the children render while the first catalogs load (keys of what is
  // still coming), as without a gate.
  loading: spinner = children,
  suspense,
}: I18nProviderProps): ReactElement => {
  const x = core(i);
  const get = () => x.s();
  // Not gated: painted already, or a server or hydration render — React reads the server
  // snapshot there, which marks `open` (with the state itself: any truthy value does).
  let open: unknown = painted.has(i);
  const s = useSyncExternalStore(i.on, get, () => (open = get()));
  // A provider of the instance already provided above is no ownership boundary: the outer
  // view and handover chain go on through it (the inner handover's payload still wins).
  const o = useContext(C);
  const v = useMemo((): Ctx => (o && o[0] == i ? o : [i, s]), [i, s, o]);
  // The first paint waits while a load is in flight for a namespace that is not ready —
  // the core's `isReady`: no catalog of the locale on screen, a parent or a fallback locale
  // (one of another locale shows no text of this one) — and while a switch a plugin started
  // at creation (`detect()`) is pending, but never on a server or in a hydration: the
  // hydration renders what the server rendered (the children), and an `<I18nHandover>`
  // anywhere among them brings its catalogs at commit.
  const busy = !open && (x.g || s.ld.some((k) => !x.r(s, k.split("\0")[1])));
  // Painted when a render without the gate COMMITS: a render React abandons changes
  // nothing about the first paint.
  useEffect(() => void (busy || painted.add(i)));
  if (busy && suspense) throw i.ready;
  return provide(v, busy ? spinner : children);
};

/**
 * What a plain `{x}` prints as text (`String(value)`), or a list of them. A plain `{x}` is
 * always text: markup comes only from tags.
 */
type Text = string | number | bigint | boolean | Date | null | undefined;

/**
 * Params of a message in a project with no generated catalogs: a value printed as text or a
 * tag handler. An element is no param: `Hello, <strong>{name}</strong>!` with
 * `components={{ strong: "strong" }}` renders it. The handler member gives an inline
 * `(chunks) => <a>{chunks}</a>` its argument type, so it needs no annotation. The handler
 * receives a React node (a Fragment of the tag's content), so one annotated with a narrower
 * type (`(c: string) => …`) is refused: it would throw at run time.
 * `C` is `<T>`'s `components` map, a prop under the same index signature.
 */
export type UntypedParams<C = never> = Record<
  string,
  Text | readonly Text[] | ((chunks: ReactNode) => unknown) | C
>;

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
    ) => ReactNode
  : BoundTFor<NS, ReactNode, 2, Readonly<Record<string, TagComponent>>>;

/** What `useI18n(ns)` returns. */
export interface UseI18n<NS extends string = "default"> {
  /**
   * `t()` against what this render shows. A call whose params are all text (strings,
   * numbers, dates…) returns a `string`; a rich message (a tag handler)
   * returns a React element, or a string when its handlers returned text or the key is
   * missing, so such a call is typed `string | ReactElement`, with or without generated
   * catalogs: the message decides at run time.
   */
  readonly t: [NsOf] extends [never]
    ? UntypedT<ReactElement, UntypedParams>
    : TFor<NS, ReactElement>;
  /** `<T>` bound to this namespace; the same component on every render. */
  readonly T: BoundT<NS>;
  readonly locale: string;
  readonly dir: "ltr" | "rtl";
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
  readonly isReady: boolean;
  /**
   * `!isReady && isFetching`: no usable catalog yet and one is loading, so render a placeholder
   * (`if (isLoading) return <Skeleton />`). True at a first load, again at a retry through
   * `i18n.load(ns)`, and during a switch when no usable catalog is on screen; `false` during a
   * switch beside usable text, which stays on screen.
   */
  readonly isLoading: boolean;
  /**
   * `useI18n(ns)`: a catalog of `ns` is loading, for any locale (a switch in progress too, a
   * background load beside a usable catalog), or will load when this hook holds the
   * namespace at commit. On a server nothing commits, so nothing loads there: preload the
   * route's namespaces with `i18n.load(ns)` before the render (else the server and the
   * hydration render the loading branch, and the browser loads it at commit). `false` once a
   * load failed with nothing in flight: with no usable catalog that is the "unavailable" state
   * (`isReady` false too), never an endless one; with a fallback locale's catalog in,
   * `isReady` is true. For a busy indicator beside the text, or to wait before rendering
   * (`if (isFetching) await i18n.load(ns)`); the placeholder branch is `isLoading`.
   * `useI18n()` (or `undefined`): true when this holds for `default` or SOME namespace of the
   * `namespaces` option; a namespace outside them changes nothing.
   */
  readonly isFetching: boolean;
  /**
   * `useI18n(ns)`: text of `ns` renders, but from a fallback locale's catalog alone: no
   * catalog of the locale's own chain (the locale and its parents, `pt` for `pt-BR`) is in
   * place — it failed to load, does not exist, or is still loading.
   * `isFallback && !isFetching`: it failed or does not exist, and, when a loader is
   * configured, `i18n.load(ns)` retries.
   * `false` when nothing is usable (`isReady` is `false` then), when a parent's catalog is in,
   * with no fallback locale, and when the fallback locale is the locale or one of its parents.
   * Per catalog, not per key: an own catalog that lacks a key still falls back for that key,
   * with `isFallback` false.
   * `useI18n()` (or `undefined`): true when this holds for `default` or SOME namespace of the
   * `namespaces` option, each on its own: it can be true while another of them has no usable
   * catalog yet (`isReady` false, `isLoading` true while that one loads).
   */
  readonly isFallback: boolean;
  /**
   * The instance's `setLocale()`: resolves `undefined`, or an `Error` (the old locale stays)
   * when this is still the latest valid call and the locale's catalogs failed in every namespace it
   * awaited, with no catalog for the locale or its parents in any of them; a `RangeError` for an
   * invalid locale tag. A call overtaken by a later `setLocale()` resolves `undefined`. With no
   * loader nothing fails. In a Next.js Server Component
   * (`@comvi/next`) it throws synchronously: the locale is the URL's.
   */
  readonly setLocale: (locale: string) => Promise<Error | undefined>;
  /**
   * `i18n.has()` against what this render shows (a handover's catalogs too), in this hook's
   * namespace unless `ns` names another. `has(key)` agrees with what `t` renders;
   * `fallback: false` checks the exact locale only.
   */
  readonly has: I18n["has"];
  readonly i18n: I18n;
}

/**
 * Bound `<T>` per namespace: one component identity for the app's lifetime. Prototype-free,
 * so a namespace called `constructor` or `toString` gets its own component.
 */
const Ts = N<(props: object) => ReactNode>();

/**
 * The i18n of the nearest `<I18nProvider>`. `ns` (default `default`) is the namespace of `t`
 * and `T`, and of the three flags when given: with no `ns` they read `default` and every
 * namespace of the `namespaces` option, so `useI18n()` is not `useI18n("default")` there.
 * The component holds it from its commit to its unmount (or a change of `ns`): while held it
 * loads for the locale on screen and for every locale `setLocale()` switches to; with no
 * consumer left it stays cached but a switch does not load it. A failed load of it is not
 * asked again by a remount — `i18n.load(ns)` retries.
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
  const c = useCtx();
  const [i, s] = c;
  const x = core(i);
  const n = ns || "default";
  // Held at commit, released by the cleanup (unmount, a new `ns`): a render React abandons
  // holds nothing. `default` too: an app whose `namespaces` option leaves it out loads it on
  // first use (a hold never rejects; `i18n.load(ns)` is the call that reports).
  useEffect(() => x.h(n), [x, n]);
  // Development: until that commit (Suspense may delay it), reads of `n` are not idle ones.
  // Only the core's development build defines `p`: a development binding may run on the
  // production core (a dev server that processes the binding and leaves the core external).
  if (__DEV__) x.p?.(n);
  // The flags' namespaces: `ns`, or with no argument `default` (what its `t` reads) and the
  // `namespaces` option's (duplicates change nothing in `every` / `some`).
  const a = [n, ...((ns === undefined && x.o.namespaces) || [])];
  return useMemo(() => {
    // From this render's snapshot (a handover's view at hydration). Until the hold at commit,
    // what the hold will load is loading already: no frame that says "unavailable", no
    // `missing_key`.
    const r = a.every((m) => x.r(s, m));
    const f = a.some((m) => x.w(s, m));
    return {
      locale: s.locale,
      dir: s.dir,
      isReady: r,
      isLoading: !r && f,
      isFetching: f,
      isFallback: a.some((m) => x.r(s, m) > 1),
      setLocale: i.setLocale,
      has: x.has(s, n),
      i18n: i,
      // `node` joins rich parts into one node and, through the core, gives every tag
      // handler its children as ONE node: `<a>{chunks}</a>`
      // renders nested tags without React's missing-key warning.
      t: ((k: string, p?: Record<string, unknown>) =>
        node(x.tr(s, k, p, n, node))) as UseI18n<NS>["t"],
      T: (Ts[n] ||= (q) => {
        if (__DEV__) boundNs(n, q as never);
        return read({ ...q, ns: n } as never);
      }) as BoundT<NS>,
    };
  }, [c, ns]);
};

/** Development: (key, ns, bound namespace) triples an `ns` prop on a bound `<T>` was warned of. */
const boundWarned = /* @__PURE__ */ new Set<string>();
/** Development: an `ns` prop on the `<T>` of `useI18n(n)` is overridden by `n`; say so once. */
const boundNs = (n: string, q: { i18nKey?: string; ns?: unknown }) => {
  const k = `${q.i18nKey}\0${q.ns}\0${n}`;
  if (q.ns === undefined || boundWarned.has(k)) return;
  boundWarned.add(k);
  console.warn(
    `[${named(B)}] ns="${q.ns}" on the bound <T> of useI18n("${n}") is ignored: it reads "${n}". To read "${q.ns}", use the exported <T> or useI18n("${q.ns}")`,
  );
};

/**
 * What renders a tag through `components`: an HTML tag name (`"strong"`), a
 * component, or `{ component, props }` for one that needs props of its own
 * (`{ component: "a", props: { href: "/terms" } }`); the tag's content is its `children`.
 */
export type TagComponent =
  | string
  | ComponentType<{ children?: ReactNode }>
  | { component: string | ComponentType<any>; props?: Readonly<Record<string, unknown>> };

/** The locale this render shows. Re-renders on a locale change only, not on a namespace load. */
export const useLocale = (): string => {
  const l = useContext(L);
  // `""` is no provider of this copy above (a provider always has a locale). With none of any
  // copy it stays `""` (outside a provider is the empty locale); under another copy's provider
  // development names the two copies. `anyCopy` is read only then: a valid tree subscribes to
  // the locale alone.
  if (__DEV__ && !l && useContext(anyCopy)) none();
  return l;
};

/**
 * `<T i18nKey ns? locale? markers? components? {...params}>`: typed by the generated
 * catalogs when declared. A tag param is required unless `components` is passed (it may
 * render the tag; a tag it leaves out is not checked, a name the message lacks errs where the
 * map is written in place).
 * `markers={false}` keeps an in-context editor session from marking this message.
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
    ) => ReactNode
  : // The typo guard of `t()` is in the shared core type: see TComponentFor.
    TComponentFor<ReactNode, 2, Readonly<Record<string, TagComponent>>>;

/** `<T>`'s render: reads the message, never loads. */
const read = (
  q: {
    i18nKey: string;
    ns?: string;
    components?: Record<string, TagComponent>;
  } & Record<string, unknown>,
) => {
  // A tag name, a component, or `{ component, props }` (the core seam shared with the server
  // `<T>` of `@comvi/next`).
  const p = components(q, createElement);
  const [i, s] = useCtx();
  const x = core(i);
  // The props are the params: `ns`, `locale` and `markers` are per-call options the core
  // reads off them, and `i18nKey` is a param no message uses.
  return node(x.tr(s, p.i18nKey, p as never, p.ns, node));
};

/**
 * Renders one message; params are props. A tag renders through, in this order: a prop of
 * the tag's name (`link={(c) => <a href="/terms">{c}</a>}`), then its entry in `components`
 * (`components={{ b: "strong", link: { component: "a", props: { href: "/terms" } } }}`) — a
 * prop or an entry that is `undefined` leaves the tag to the next; with neither, the tag's
 * content renders as text. Every prop but `i18nKey`, `components` and the per-call options
 * `ns`, `locale` and `markers` is a message param — `children` and `className` too, so a tag
 * named like a DOM prop is still a handler. `ns` is explicit: `<T>` never takes the namespace
 * of a `useI18n(ns)` above it; `useI18n(ns).T` is the bound one. `<T>` reads only: it
 * loads nothing, `<T ns="account">` neither — `useI18n("account")` in the component (or
 * `i18n.load`, the `namespaces` option) loads it. `markers={false}` opts the message
 * out of an in-context editor session.
 */
export const T = ((p) => read(p as never)) as TComponent;
