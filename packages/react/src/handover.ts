/**
 * `<I18nHandover catalogs locale>` (the commit
 * model). It renders its subtree from a RENDER-LOCAL state,
 * `view(published, catalogs, locale)`: catalogs handed over as a prop (an SSR or RSC
 * payload) and a target locale render at once, and are PUBLISHED (`add()`, `setLocale()`)
 * only at commit, so a render React abandons, suspends or runs on the server publishes
 * nothing.
 *
 * Its own module, built into its own chunk (vite.entries.ts): an app without a server
 * payload carries none of it, not even its React imports (the binding's size cap).
 */
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";
import type { I18n } from "@comvi/core";
import { canonicalize, core, N, view, named } from "@comvi/core/internal";
import type { CatalogInput } from "@comvi/core";
import { provide, useCtx, type Ctx } from "./binding";

declare const __DEV__: boolean;

/**
 * An effect of the commit phase, before any passive effect of the subtree (`useLayoutEffect` in
 * a browser). React 18 warns about useLayoutEffect in a server render; the server runs no effects.
 * Also `@comvi/next`'s (through `@comvi/react/internal`): its owner sets plugins up in it.
 */
export const useCommit = typeof document < "u" ? useLayoutEffect : useEffect;

/**
 * Catalogs by namespace, then locale, as a server payload carries them (`handover()` of
 * `@comvi/core/ssr`, flat) or as an app writes them (flat or nested, as `createI18n({ catalogs })`
 * takes them): `null` is a load that failed on the server. Plain data objects, read by their OWN
 * keys; what inherited properties do is not defined.
 */
export type HandoverCatalogs = Readonly<
  Record<string, Readonly<Record<string, CatalogInput | null>>>
>;

/** The handover's target as given (see `I18nHandover`). */
type Given = readonly [I18n, string | undefined, string, number, HandoverCatalogs | undefined | 0];

export interface I18nHandoverProps {
  /**
   * Catalogs to render with before the instance holds them (an SSR or RSC payload). Each slot
   * FULLY REPLACES the instance's slot, the first time and every later time: a key it lacks is
   * gone, `{}` is an empty catalog; a slot it omits is not changed; with two handovers on one
   * instance the last payload applied wins per slot, and NESTED ones whose payloads arrive in one
   * commit apply the outer one first, so the inner one wins. A nested handover's `null` slot over
   * a catalog the instance (or the outer payload) holds changes nothing, in the render and at
   * commit. `add()` stays a patch. Committed once per
   * object. The handover receives a stable server snapshot: a new object means a new handing-over,
   * and an inline literal per render does not meet this contract (a `null` slot then aborts an
   * explicit retry, a catalog replaces an `add()` patch). In the browser, read the payload once
   * (module scope or `useState(() => …)`). On the server, the payload belongs to one request:
   * build it in that request and pass it as a prop; never keep it in a module variable. With
   * several handovers on one shared instance, the initial catalogs must be in the instance before
   * hydration (create it from the first paint's payload, as the payload boundary of `@comvi/next` does); support of
   * a single handover without pre-filling does not mean independent sibling subtrees can agree
   * their data before commit. A `null` slot means what it means in
   * `createI18n({ catalogs })`: the load failed on the server — the subtree renders without
   * it (the fallback the server rendered), and at commit the instance drops a catalog it held
   * for it and does not ask for it until `i18n.load(ns)` or a switch to its locale. A render
   * with that payload knows the load failed: translation, `isReady` and `isFetching` read the pair
   * as failed, as the server did (a hydration takes the server's branch) — no load predicted, a
   * client load of it already in flight not shown (the commit aborts it), and the same in a
   * nested handover whose payload does not mention the pair. An explicit retry shows its flight.
   */
  catalogs?: HandoverCatalogs;
  /**
   * The locale to render in (a route parameter, matched against the supported locales first).
   * The subtree renders in it at once and the instance switches at commit; a later
   * `setLocale()` wins until this prop changes. A switch that fails (no catalog of the locale
   * loads) gives the target up: the subtree renders the instance's locale again; so does one a
   * `setLocale()` overtook when, once nothing loads, the instance's locale has not moved. A
   * target that is not a tag (`""`, `"!!"`) is a configuration error: the render throws a
   * `RangeError` before the children render, and nothing reaches the instance. Absent: no target.
   */
  locale?: string;
  children?: ReactNode;
}

/**
 * Renders its subtree with `catalogs` and in `locale` before the instance has them, and
 * hands both to the instance at commit (inside an `<I18nProvider>`).
 *
 * Order: data → gate → content. The first paint's payload goes to `createI18n({ ...options,
 * ...payload })`, before an `<I18nProvider loading | suspense>` decides its gate; the provider
 * does not look for a handover inside the subtree it gates, which renders only when the gate
 * opens on a client render. A hydration is never gated: there it works at any depth.
 */
export const I18nHandover: (props: I18nHandoverProps) => ReactElement = ({
  catalogs,
  locale: target,
  children,
  // INTERNAL (`@comvi/next`'s joined boundary): keep a catalog in place under a `null` slot,
  // as a nested handover does, though no handover is above (a plain `<I18nProvider>` is).
  k,
}: I18nHandoverProps & { k?: 1 }): ReactElement => {
  if (target !== undefined && !canonicalize(target))
    throw RangeError(__DEV__ ? `[${named("@comvi/react")}] invalid locale "${target}"` : target);
  // `up`: the commit of a handover above on the same instance (none below a provider); `o`:
  // the payloads that chain committed in this commit.
  const [i, base, up, o] = useCtx();
  const [m] = useState<HandoverCatalogs[]>([]);
  const x = (o || m) as HandoverCatalogs[];
  // A `null` slot over a catalog in place changes nothing: in a nested or a joined handover.
  const keep = k || up;
  // Locale handover as DERIVED state, never a render-time write: render the target while
  // the published locale has not moved since the prop was given (`lrev`), then follow it.
  // [instance, target, locale and `lrev` when the target was given, the payload the target was
  // given up for (0: none)].
  const [given, setH] = useState<Given>(() => [i, target, base.locale, base.lrev, 0]);
  let h = given;
  if (h[0] != i || h[1] != target) setH((h = [i, target, base.locale, base.lrev, 0]));
  // The target is pursued until the published locale moves (it lands, or an explicit
  // `setLocale()` wins); it is given up, for the payload it was decided on only, when its switch
  // fails, or when a `setLocale()` overtook that switch and everything settled without a move.
  const go = target && target != h[2] && h[3] == base.lrev;
  const loc = go && h[4] !== catalogs ? target : base.locale;
  /** The [instance, catalogs] pair published last (written at commit only). */
  const done = useRef<readonly [I18n, HandoverCatalogs]>(undefined);
  const fresh = (d = done.current) => catalogs && !(d && d[0] == i && d[1] == catalogs);
  /**
   * The commit of this payload, outer ones first: when payloads of several handovers arrive in
   * one commit (a first load, `router.refresh()`), the inner one is written last and wins; an
   * outer one's own effect, run after, finds its payload written. Alone, the later one wins.
   */
  const put = () => {
    if (up) up();
    if (fresh()) {
      // Own keys only, as view() renders them: an inherited catalog is never committed. Each
      // slot fully replaces the instance's (a key the server no longer has is gone, `{}` is
      // empty, `null` fails the pair); a slot the payload omits is not changed — nor, in a
      // nested handover, a `null` one over a catalog the instance holds.
      for (const n of Object.keys(catalogs!))
        for (const l of Object.keys(catalogs![n]))
          if (!(keep && catalogs![n][l] === null && core(i).s().c[n]?.[l]))
            core(i).f(l, n, catalogs![n][l]);
      done.current = [i, catalogs!];
      // Recorded for this commit only (its effects run in one synchronous pass).
      if (x.push(catalogs!) < 2) queueMicrotask(() => void (x.length = 0));
    }
  };
  const v = useMemo(
    (): Ctx => [i, view(i, base, fresh() ? catalogs! : {}, loc, keep), put, x],
    // `up` too: a stored `put` must call the current outer commit, never an old payload's.
    [i, base, catalogs, loc, up],
  );
  useCommit(put, [i, catalogs]);
  /** This handover's switch in flight (0: none). */
  const q = useRef<unknown>(0);
  // The locale is decided when the instance, the target or the payload changes, by the CURRENT
  // payload — while the target is still pursued: a new payload never undoes a setLocale() made
  // since. Runs after the catalogs effect, so the switch finds the handed-over catalogs in place.
  useCommit(() => {
    // The core's switch of a handover: a pair the current payload carries as `null` is the
    // server's result (not asked for again, no reason to stay), where `setLocale()` retries it —
    // so is one a nested payload committed in this same commit carries (a joined page's). A
    // target back to the published locale while this handover's switch is still in flight
    // supersedes that switch, or it would land under the new target.
    if (go ? target != i.locale : q.current && target == h[2]) {
      let p = catalogs;
      for (const c of x) for (const n of Object.keys(c)) (p = N(p))[n] = N(p[n], c[n]);
      const r = (q.current = core(i).L(target!, p));
      // Gives the target up for this payload, so the subtree renders the instance's locale
      // instead of keys in the target.
      const out = () =>
        setH((h) => (h[0] == i && h[1] == target ? [i, target, h[2], h[3], catalogs] : h));
      // Overtaken by a switch of another caller (`setLocale()`): the target waits while anything
      // loads, then is given up — nobody pursues it any more. Had the locale moved meanwhile, the
      // target is no longer rendered (`go`), so giving it up changes nothing. A newer switch of
      // this handover decides for itself.
      const w = (): unknown => q.current || (core(i).s().ld.length ? i.ready.then(w) : out());
      void r.then((f) => {
        if (q.current == r) q.current = 0;
        // Refused (reported through onError already: load_failed; the render refused an
        // invalid tag): given up at once.
        if (f) out();
        else w();
      });
    }
  }, [i, target, catalogs]);
  return provide(v, children);
};
