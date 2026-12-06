/**
 * The oracle of the prefix-only core (`src/routing/core.prefix.ts`, what `withComvi()` aliases
 * `@comvi/next/routing-core` to in the browser build of a routing without `pathnames`): the
 * browser's href contract, switch, `usePathname` and cookie, wired once to the prefix-only core
 * and once to the full core (`src/routing/core.ts`), asked the same generated prefix-only inputs
 * (every prefix mode, custom prefixes, `trailingSlash`, destinations, a base path), the answers
 * (a value, an error by its code and message, the development warnings, `document.cookie`)
 * required equal; and the strings the engine (`@comvi/locale-routing`) writes for the same
 * input, where it has one, equal too.
 */
import { createElement, type ReactNode } from "react";
import { act, render } from "@testing-library/react";
import { formatUrl } from "next/dist/shared/lib/router/utils/format-url.js";
import { vi } from "vitest";
import * as E from "@comvi/locale-routing";
import { LOCALES, MODES, VALUES, paths, rng, run, type Mode } from "./oracle";

type Utils = typeof import("../../src/routing/utils");
type Switch = typeof import("../../src/routing/switch");
type Hooks = typeof import("../../src/routing/hooks");
type Context = typeof import("../../src/routing/context");
type LocaleSwitch = typeof import("../../src/routing/localeSwitch");
type Prefix = typeof import("../../src/routing/core.prefix");
type MapRule = typeof import("../../src/client/MapCookieRule");
interface Wired {
  mapRule: MapRule;
  utils: Utils;
  sw: Switch;
  hooks: Hooks;
  context: Context;
  cookie: LocaleSwitch;
}

/** The browser's modules wired to one core: `prefix` (with `bug` over it, the seeded bug) or the full one. */
async function wire(prefix: boolean, bug?: Partial<Prefix>): Promise<Wired> {
  vi.resetModules();
  if (prefix)
    vi.doMock("@comvi/next/routing-core", async () => ({
      ...(await vi.importActual<Prefix>("../../src/routing/core.prefix")),
      ...bug,
    }));
  else vi.doUnmock("@comvi/next/routing-core");
  const out: Wired = {
    mapRule: await import("../../src/client/MapCookieRule"),
    utils: await import("../../src/routing/utils"),
    sw: await import("../../src/routing/switch"),
    hooks: await import("../../src/routing/hooks"),
    context: await import("../../src/routing/context"),
    cookie: await import("../../src/routing/localeSwitch"),
  };
  // the wiring itself: the prefix-only core's seam answers are one function, the full core's not
  const core = await import("@comvi/next/routing-core");
  if ((core.templateHref === core.matchHref) !== prefix) throw new Error("wired to the wrong core");
  vi.doUnmock("@comvi/next/routing-core");
  return out;
}

/** Next's `usePathname` as the tests set it (the browser's pathname, base path off). */
export const nextPath = { current: "/" };

type Shape = {
  locales: string[];
  defaultLocale: string;
  localePrefix: Mode;
  trailingSlash?: boolean;
  localePrefixes?: Record<string, string>;
  localeCookie?: unknown;
};
type Dest = { d: string; o?: string; m?: Mode };
type DestOf = (locale: string, op: 0 | 1 | 2) => Dest;

/** Every prefix-only routing: the modes × `trailingSlash` × custom prefixes × a cookie option. */
export function prefixShapes(): Shape[] {
  const out: Shape[] = [];
  for (const localePrefix of MODES)
    for (const trailingSlash of [undefined, true, false])
      for (const localePrefixes of [undefined, { de: "/deutsch", fr: "/fr-fr" }])
        for (const localeCookie of [undefined, { name: "lang", sameSite: "strict" }]) {
          if (localePrefixes && localePrefix === "never") continue;
          out.push({
            locales: [...LOCALES],
            defaultLocale: "en",
            localePrefix,
            trailingSlash,
            ...(localePrefixes && { localePrefixes }),
            ...(localeCookie && { localeCookie }),
          });
        }
  return out;
}

/** What `withComvi()` writes and the provider normalizes, without a map. */
const routingOf = (s: Shape) => ({ ...s, pathnames: {} }) as never;

const DEST_OFS: (DestOf | undefined)[] = [
  undefined,
  (l) => ({ d: l === "fr" ? "fr" : "en" }),
  (l) => (l === "fr" ? { d: "fr", o: "https://fr.example.test/base" } : { d: "en" }),
  (l) =>
    l === "de"
      ? { d: "de", o: "https://de.example.test", m: "as-needed" }
      : { d: "en", m: "never" },
];

const EXTRA = [
  "/",
  "/about",
  "/about/",
  "/de",
  "/de/",
  "/DE/about",
  "/deutsch/about",
  "/fr-fr",
  "/en/blog/x",
  "//evil.example",
  "/a/../b",
  "/x/./y/",
  "/%2e%2e/x",
  "/a\\b",
  "/blog/[x]",
  "/v1.2",
  "/file.txt",
  "/ü/%C3%BC",
  "/%ZZ",
];
const SUFFIXES = ["", "?q=1#h", "#h", "?a=b&c=d"];
const OTHERS: unknown[] = [
  "",
  "https://example.com/a?x=1#y",
  "//cdn.example.com/x",
  "mailto:a@b.c",
  "#top",
  "?page=2",
  "about",
  "./x",
  "javascript:alert(1)",
  " \tjavascript:x",
  { protocol: "https", host: "example.com", pathname: "/a", query: { x: "1" } },
  { protocol: "javascript", pathname: "x" },
  { pathname: "" },
  { pathname: "/about", query: { q: "1", n: ["2", "3"] }, hash: "h" },
  { pathname: "/blog/[x]", params: { x: "a b" }, query: { q: "1" } },
  { pathname: "/de/about", hash: "#x" },
  { pathname: "javascript:x" },
  { href: "javascript:x", pathname: "/a" },
  { pathname: "about" },
];

/** One run's tally: per category, equal answers, and the first difference of each. */
export interface PrefixTally {
  reach: Set<string>;
  equal: Record<string, number>;
  differ: Record<string, { n: number; first: unknown }>;
}

function eq(t: PrefixTally, cat: string, a: unknown, b: unknown, input: unknown): void {
  if (JSON.stringify(a) === JSON.stringify(b)) t.equal[cat] = (t.equal[cat] ?? 0) + 1;
  else (t.differ[cat] ??= { n: 0, first: { input, a, b } }).n++;
}

/** An answer and the development warnings it gave. */
function answer(f: () => unknown): unknown {
  const warn = console.warn as unknown as { mock: { calls: unknown[][] } };
  const before = warn.mock.calls.length;
  const value = run(f);
  return [value, warn.mock.calls.slice(before).map((c) => String(c[0]))];
}

/**
 * Light (prefix-only core) against full, and against the engine, on every prefix-only input.
 * `prod`: the production build (`__DEV__` false), so only what production answers is compared.
 */
export async function prefixOracle(
  seed: number,
  prod: boolean,
  bug: Partial<Prefix> | undefined,
  locale: { current: string },
) {
  const light = await wire(true, bug);
  const full = await wire(false);
  const random = rng(seed);
  const t: PrefixTally = { reach: new Set(), equal: {}, differ: {} };
  const ps = [...new Set([...EXTRA, ...paths(random, {}, 40)])];

  for (const s of prefixShapes()) {
    const routing = routingOf(s);
    const r = { ...s, pathnames: {} } as never;
    for (const l of [...LOCALES, "xx"])
      for (const op of [0, 1, 2] as const)
        for (const destOf of DEST_OFS) {
          const dest = destOf && destOf(l, op);
          const both = (cat: string, href: unknown, engine?: unknown) => {
            const a = answer(() => light.utils.urlOf(r, href as never, l, op, destOf as never));
            eq(
              t,
              cat,
              a,
              answer(() => full.utils.urlOf(r, href as never, l, op, destOf as never)),
              [href, l, op],
            );
            if (engine !== undefined)
              eq(t, cat + " = engine", (a as unknown[])[0], engine, [href, l, op]);
            const link = (u: Utils) =>
              answer(() => {
                const x = u.linkHref(r, href as never, l, op, destOf as never);
                return typeof x === "string" ? x : formatUrl(x);
              });
            eq(t, cat + " <Link>", link(light.utils), link(full.utils), [href, l, op]);
            eq(
              t,
              "warnNoUrl",
              answer(() => light.utils.warnNoUrl(r, href as never, l)),
              answer(() => full.utils.warnNoUrl(r, href as never, l)),
              [href, l],
            );
          };
          for (const p of ps) {
            for (const suffix of SUFFIXES) {
              const href = p + suffix;
              // the engine's URL of a written path (a localized URL goes as written: not the engine's)
              const local = E.localeOf(p.split("/")[1]!, s.locales, s.localePrefixes);
              both(
                "a path",
                href,
                local && E.cleanPath(p) === p
                  ? undefined
                  : // a path a browser reads as another host has no URL (the href rule)
                    p.startsWith("//")
                    ? ""
                    : run(() => E.formatUrl(undefined, s, href, l, { op, dest })),
              );
            }
            both("{ pathname, query, hash }", {
              pathname: p,
              query: { q: "1" },
              hash: "h",
            });
            both("{ pathname, params }", {
              pathname: p,
              params: { x: "a", r: ["b", "c"] },
            });
          }
          for (const o of OTHERS) both("other hrefs", o);
        }

    // the switch, as `useSwitchLocalePath` calls it
    for (const p of ps)
      for (const pathname of [p, "/de" + p, "/fr" + p, "/deutsch" + p, "/fr-fr" + p])
        for (const current of LOCALES)
          for (const target of [...LOCALES, "xx"]) {
            const v = VALUES[Math.floor(random() * VALUES.length)];
            const destOf = DEST_OFS[Math.floor(random() * DEST_OFS.length)];
            const unp = random() < 0.2 ? LOCALES : undefined;
            const a = answer(() =>
              light.sw.switchLocalePath(
                routing,
                pathname,
                current,
                target,
                v as never,
                destOf as never,
                unp,
              ),
            );
            eq(
              t,
              "switchLocalePath",
              a,
              answer(() =>
                full.sw.switchLocalePath(
                  routing,
                  pathname,
                  current,
                  target,
                  v as never,
                  destOf as never,
                  unp,
                ),
              ),
              [pathname, current, target, v],
            );
            // the engine: a path off the map is prefixed (`//…` kept); development: values name no parameter
            const engine = run(() => {
              if (!s.locales.includes(target)) return "";
              const op = target === current ? 0 : 1;
              const rest = full.utils.pathWithoutLocale(routing, pathname, current);
              const given =
                v &&
                Object.prototype.hasOwnProperty.call(v, target) &&
                (v as Record<string, Record<string, unknown>>)[target];
              if (!prod && given && Object.keys(given).some((n) => given[n] !== undefined))
                return "";
              // a request path read as `//host` leaves the site: no URL (the href rule)
              return rest.startsWith("//")
                ? ""
                : E.finishUrl(s, rest, target, {
                    op,
                    dest: destOf && destOf(target, op),
                  });
            });
            eq(t, "switchLocalePath = engine", (a as unknown[])[0], engine, [
              pathname,
              current,
              target,
              v,
            ]);
            const url = (a as unknown[])[0];
            t.reach.add(
              url === ""
                ? "switch:none"
                : typeof url === "string" && url.startsWith("http")
                  ? "switch:absolute"
                  : "switch:url",
            );
          }

    // `usePathname` (the canonical path of the page: the path without its locale, with no map)
    for (const p of ps)
      for (const pathname of [p, "/de" + p, "/deutsch" + p, "/en" + p])
        for (const l of LOCALES)
          for (const unp of [undefined, LOCALES]) {
            const rest = full.utils.pathWithoutLocale(routing, pathname, l);
            const a = run(() => light.utils.getCanonicalPathname(rest, routing, l, unp));
            eq(
              t,
              "usePathname",
              a,
              run(() => full.utils.getCanonicalPathname(rest, routing, l, unp)),
              [pathname, l],
            );
            eq(t, "usePathname = engine", a, rest, [pathname, l]);
          }

    // `<MapCookieRule>` (where an app renders it): whether a landed navigation records its locale
    for (const p of ps.slice(0, 12))
      for (const l of LOCALES)
        for (const cookie of ["en", "de", "fr", "xx"])
          for (const previousPath of [undefined, p, "/de" + p])
            for (const v of [undefined, { de: { x: "a" } }]) {
              const decide = (w: Wired) =>
                run(() =>
                  w.mapRule.mapCookieRule(
                    routing,
                    l,
                    "/" + l + p,
                    cookie,
                    "de",
                    previousPath,
                    v && previousPath ? [{ pathname: previousPath, value: v as never }] : [],
                    null,
                  ),
                );
              eq(t, "MapCookieRule", decide(light), decide(full), [p, l, cookie, previousPath]);
            }

    // the click-time cookie (`<Link locale>`, the router)
    for (const l of [...LOCALES, "xx", " de"]) {
      const cookie = (w: Wired) => {
        const writes: string[] = [];
        const spy = vi.spyOn(document, "cookie", "set").mockImplementation((v: string) => {
          writes.push(v);
        });
        w.cookie.writeLocaleCookie(routing, l);
        w.cookie.writeLocaleCookie(null, l);
        spy.mockRestore();
        return writes;
      };
      eq(t, "cookie (click)", cookie(light), cookie(full), [l]);
    }
  }

  // the hooks and the provider, rendered: `usePathname`, `useSwitchLocalePath` and the cookie a
  // landed navigation records, with and without a base path
  for (const s of prefixShapes().filter(() => random() < 0.5))
    for (const base of ["", "/base"])
      for (const [from, to, l0, l1] of [
        ["/about", "/de/about", "en", "de"],
        ["/de/x/", "/x/", "de", "en"],
        ["/deutsch/x", "/fr-fr/x", "de", "fr"],
        ["/fr/a?b", "/a", "fr", "en"],
        ["/en", "/de", "en", "de"],
      ] as const) {
        const seen = async (w: Wired) => {
          const writes: string[] = [];
          const spy = vi.spyOn(document, "cookie", "set").mockImplementation((v: string) => {
            writes.push(v);
          });
          w.context.resetCommittedLocale();
          vi.stubEnv("__NEXT_ROUTER_BASEPATH", base);
          const shown: unknown[] = [];
          const Probe = () => {
            const sw = w.hooks.useSwitchLocalePath();
            shown.push([w.hooks.usePathname(), ...LOCALES.map((x) => sw(x))]);
            return null;
          };
          const tree = (at: string): ReactNode => {
            locale.current = at;
            return createElement(w.context.RoutingProvider, {
              routing: routingOf(s),
              locale: at,
              children: createElement(Probe),
            });
          };
          history.replaceState(null, "", base + from);
          nextPath.current = from;
          const view = render(tree(l0) as never);
          history.replaceState(null, "", base + to);
          nextPath.current = to;
          await act(async () => view.rerender(tree(l1) as never));
          view.unmount();
          spy.mockRestore();
          vi.unstubAllEnvs();
          return { shown, writes };
        };
        const a = await seen(light);
        eq(t, "provider + hooks (rendered)", a, await seen(full), [s, base, from, to]);
        // what the renders reached: a landed switch recorded, the hooks answered
        if (a.writes.length) t.reach.add("cookie recorded");
        if (a.shown.length >= 2) t.reach.add("rendered twice");
      }
  return t;
}
