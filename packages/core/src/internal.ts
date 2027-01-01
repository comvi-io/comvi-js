/**
 * @comvi/core/internal — seams for bindings, devtools and benches. Not documented,
 * no semver guarantee.
 *
 * The binding surface is three functions over an instance's immutable {@link State}:
 * `state(i18n)` (the published snapshot), `view(i18n, state, extra)` (a render-local
 * snapshot with extra catalogs layered in, never published, `rev` unchanged) and
 * `translate(i18n, state, key, params, ns)`, plus `loading(state, ns)`,
 * `coming(i18n, state, ns)` (`isFetching`), `available(i18n, state, ns)` (`isReady`) and
 * `acquire(i18n, ns)` (a consumer's hold) — or, in a binding, `core(i18n)`, the seam those
 * read. A state carries the marking hook of an editor session (`mk`),
 * which only the `/devtools` handle sets; nothing here sets it. `handover(i18n)`
 * is what a server render gives the browser.
 */
import type { Rendered } from "./compile/cache";
import { arg, type Env, type Params } from "./compile/scanner";

/**
 * The instance's clock (clock.ts): `live` — a render that is not a component's hydration —
 * counts from the browser's clock even when a server handed over its `serverNow`.
 */
export { clock } from "./clock";
import { core, type I18n } from "./instance";
import { dir } from "./locale";
import type { CatalogInput } from "./flat";
import { mk, N, whole, type Slot, type State, type Store } from "./state";

export { compile, render, recordFor, lookup, inherit } from "./compile/cache";
/** A prototype-free object with the own properties of its arguments copied in (state.ts). */
export { N } from "./state";
export type { Compiled, CompiledRecord, Render, Rendered } from "./compile/cache";
export type { Env, Params } from "./compile/scanner";
export { formatNumber, pluralRules, intl } from "./compile/fmt";
export { canonicalize, parents, dir, negotiate } from "./locale";
export { defaultOnError, named, reporter } from "./errors";
export type { Chain, Core } from "./instance";
/** The hooks' namespace argument (bindings, `@comvi/next`, `@comvi/nuxt`): types.ts. */
export type { BareCall, HookNs, HookUndefined, NotAKey, NotDeclared, U2I } from "./types";
// The type machinery the bindings' declarations are built from (not an app's names).
export type {
  Args,
  BoundTFor,
  CoreUntypedParams,
  NsName,
  NsOf,
  OutOf,
  TComponentFor,
  TFor,
  UntypedT,
} from "./types";
export type { Mark, Slot, State, Store } from "./state";

/**
 * The seam of `i18n` (its {@link Core}): a binding calls it once per hook and reads the
 * members it needs, so no wrapper per member ships with it. An instance of another copy of
 * the core throws, naming both versions (instance.ts).
 */
export { core };

/**
 * `Symbol.for("comvi")`: on an instance, the version of the core that created it; on a plugin,
 * the mark of the built-in `detect()` (`@comvi/next` leaves that plugin out by it).
 */
export { VER } from "./instance";

/** The published state of `i18n`. */
export const state = (i18n: I18n): State => core(i18n).s();

/**
 * A consumer of `i18n` holds namespace `ns` (a binding's `useI18n(ns)` at commit or mount):
 * `ns` is active while held, and what the current locale lacks of it loads (during a plugin's
 * switch at creation, what its target lacks: `Core.h`) — but a failed
 * load is never asked again: a remount after a failure does not refetch; `i18n.load(ns)` is
 * the explicit retry. Returns the release (call it once).
 */
export const acquire = (i18n: I18n, ns: string): (() => void) => core(i18n).h(ns);

/**
 * A render-local snapshot: `state` with `extra` (namespace → locale → catalog, flat or nested,
 * or `null` for a load that failed on the server: that slot is left out and the pair reads
 * as failed in this snapshot, so `isFetching` predicts no load for it) in place of its
 * slots, rendered in `locale` (default: the state's own; a binding's
 * locale handover renders the target before `setLocale()` lands at commit). A handed slot
 * IS its catalog: a key the catalog lacks is gone, `{}` is empty. Nothing
 * is published and `rev`/`lrev` do not move; untouched namespaces and locales keep their
 * slots (and compiled messages), and a slot that already holds exactly the catalog's messages,
 * in the same locale, gives back `state` itself (no copy per render). `keep` (a nested
 * handover's view): a `null` slot over a catalog `state` holds changes nothing — the commit
 * keeps that catalog too.
 */
export const view = (
  i18n: I18n,
  state: State,
  extra: Readonly<Record<string, Readonly<Record<string, CatalogInput | null>>>>,
  locale: string = state.locale,
  keep?: unknown,
): State => {
  let c: Store = state.c;
  // The failed pairs this snapshot carries: an outer handover's (a nested handover renders over
  // the outer one's view), then this payload's — a `null` adds its pair, a catalog removes it.
  const x = [...(state.x || [])];
  let xc: unknown;
  for (const n of Object.keys(extra))
    for (const l of Object.keys(extra[n])) {
      const slot = c[n] && c[n][l];
      const m = extra[n][l];
      if (keep && m === null && slot) continue;
      // Rendered as failed, as the server did: `isFetching` (`coming()`) skips the pair until
      // `Core.f` fails it at commit (a hydration then reads the server's flags).
      const k = l + "\0" + n;
      const at = x.indexOf(k);
      if (m === null ? at < 0 && x.push(k) : at >= 0 && x.splice(at, 1)) xc = 1;
      // A failed slot of a server payload: the view renders without its catalog, the fallback
      // the server rendered (`Core.f` takes it out of the instance at commit). Else the slot
      // becomes the catalog, flattened through the instance (syntax reported once per object).
      const next = m && whole(slot, core(i18n).n(l, n, m));
      if (next === slot || !(next || slot)) continue;
      if (c === state.c) c = N(c);
      const y = N<Slot>(c[n]);
      if (next) y[l] = next;
      else delete y[l];
      (c as Record<string, Store[string]>)[n] = y;
    }
  // The chain gives the locale's direction and canonical tag (an invalid one, which this seam
  // can be handed, renders through its fallbacks). In another locale than the published
  // one, what its chain lacks is loading (`isFetching`; never requested, it is no
  // `missing_key`) by the core's own rule: the switch at commit loads it.
  const h = core(i18n).ch(locale);
  if (c === state.c && locale == state.locale && !xc) return state;
  return Object.assign(
    mk(
      state.rev,
      state.lrev,
      locale,
      h.o ? dir(h[0][1]) : "ltr",
      c,
      state.ld,
      h.o ? h[0][1] : locale,
      // An editor session's marking hook carries over: render-local output is marked too.
      state.mk,
    ),
    { x },
  );
};

/**
 * `t()` of `i18n` against `state` (a published state or a view). `join` makes what a tag
 * handler receives from its children's parts — every handler's.
 */
export const translate = (
  i18n: I18n,
  state: State,
  key: string,
  params?: Params,
  ns?: string,
  join?: Env["j"],
): Rendered => core(i18n).tr(state, key, params, ns, join);

/**
 * `isFetching` of namespace `ns` of `i18n` in `state`: a load of it is in flight, or
 * the instance has a loader and a pair of the chain of the state's locale is neither in
 * place nor failed (what a consumer's hold loads; its render comes first).
 */
export const coming = (i18n: I18n, state: State, ns: string): boolean => !!core(i18n).w(state, ns);

/**
 * `isReady` of namespace `ns` of `i18n` in `state`: a catalog of it from the chain
 * of the state's locale (that locale, its parents, the fallback locales) is in place — an
 * empty one too; a catalog of a locale outside the chain does not count.
 */
export const available = (i18n: I18n, state: State, ns: string): boolean =>
  !!core(i18n).r(state, ns);

/** Whether a catalog load is in flight in `state` (for namespace `ns`, or any). */
export const loading = (state: State, ns?: string): boolean =>
  state.ld.some((k) => ns === undefined || k.endsWith("\0" + ns));

/**
 * The `components` prop of the React bindings' `<T>` (`@comvi/react`, and `@comvi/next`'s
 * server build, where no `"use client"` module is callable): the props without `components`, in
 * which each entry of `components` (`m`), a tag name, a component, or `{ component, props }`,
 * becomes the handler of its tag unless the props have an own handler of that name. An entry that is `undefined` leaves the tag to be rendered as text.
 * `h` is React's `createElement`; the handler receives the joined Fragment `c` and renders its
 * children, none for an empty tag (a void element refuses even that); a `br` gets its content
 * after it, as siblings. An own prop only (`arg`):
 * `p` is a plain object, so a tag named `toString` must not find Object's.
 */
export const components = <P extends { components?: Readonly<Record<string, unknown>> }>(
  { components: m, ...p }: P,
  h: (type: any, props: any, ...children: any[]) => unknown,
): P => {
  for (const k in m) {
    // A component (a function, a class, a memo/forwardRef/lazy object) has no `props` of its
    // own to misread.
    const e = m[k] as { component?: unknown; props?: object };
    if (arg(p, k) === undefined && e)
      (p as Record<string, unknown>)[k] = (c: { type: unknown; props: { children?: unknown } }) => {
        const t = e.component || e;
        // `br` takes no children (`<br>x</br>` would throw): the element, then the tag's
        // content after it, in the tag's Fragment, so no text is lost.
        return t == "br"
          ? h(c.type, null, h(t, e.props), c.props.children)
          : h(t, e.props, c.props.children && c);
      };
  }
  // `P` without `components`: its other members, read by the caller, are typed as given.
  return p as P;
};

/** What a server render hands the browser, public as `@comvi/core/ssr`. */
export { handover, type Handover } from "./ssr";
