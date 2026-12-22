/**
 * Several `<LocaleParams>` at once, in random orders of mounting, unmounting, new values and
 * navigations: after every step each switcher has what the documented rule says, worked out here
 * from what is mounted. Production build: a value a page cannot use is no error there.
 *
 * - With `children`: for the pages under the `[slug]` it was mounted with.
 * - Without: for the page the value was given on, until it is left.
 * - A switcher uses the nearest one around it with values; one outside the innermost with values,
 *   of several beside each other the last mounted, or (without `children`) given a new value.
 */
import React, { StrictMode, useSyncExternalStore } from "react";
import { act, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { payloadFor } from "../helpers/payload";
import { asData } from "../helpers/table";

import { RoutedProvider as I18nProvider } from "../../src/routing/Boundary";
import { useSwitchLocalePath } from "../../src/navigation";
import { LocaleParams } from "../../src/navigationExtras";
import type { RoutingConfig } from "../../src/routing/types";

const nav = vi.hoisted(() => {
  let pathname = "/blog/hello";
  const listeners = new Set<() => void>();
  return {
    get: () => pathname,
    go: (p: string) => {
      pathname = p;
      for (const l of listeners) l();
    },
    subscribe: (l: () => void) => (listeners.add(l), () => listeners.delete(l)),
  };
});
vi.mock("next/navigation", () => ({
  usePathname: () => useSyncExternalStore(nav.subscribe, nav.get, nav.get),
  useRouter: () => ({}),
}));

const MAP: RoutingConfig = asData({
  locales: ["en", "de"],
  defaultLocale: "en",
  pathnames: {
    "/blog/[slug]": { de: "/artikel/[slug]" },
    "/blog/[slug]/comments/[id]": { de: "/artikel/[slug]/kommentare/[id]" },
    "/tag/[slug]": { de: "/stichwort/[slug]" },
    "/about": {},
  },
});
const de = (slug: string) => ({ de: { slug } });
function Switch({ id = "in" }: { id?: string }) {
  return <span data-testid={id}>{useSwitchLocalePath()("de")}</span>;
}
const wrap = (children: React.ReactNode) => (
  <I18nProvider payload={payloadFor("en")} routing={MAP}>
    {children}
  </I18nProvider>
);
const shown = (id: string) => screen.getByTestId(id).textContent;

type Value = string | undefined;
/** `layout` is around the inside switcher and `page`; `before` and `after` are beside it. */
const IDS = ["before", "layout", "inner", "page", "after"] as const;
type Id = (typeof IDS)[number];
/** Without `children`. */
const PLAIN: readonly Id[] = ["page", "after"];
const PARENT: Partial<Record<Id, Id>> = { inner: "layout", page: "layout" };
const URLS = ["/blog/hello", "/blog/hello/comments/5", "/blog/other", "/tag/hello", "/about"];
const slugOf = (url: string) => /^\/(?:blog|tag)\/([^/]+)/.exec(url)?.[1];
/** The URL down to its slug: what a value is for. */
const under = (url: string) => /^\/(?:blog|tag)\/[^/]+/.exec(url)?.[0];

interface Mounted {
  value: Value;
  order: number;
  /** The URL down to the slug it was mounted with. */
  under: string | undefined;
  /** The page its value was given on; `undefined`: left. */
  on: string | undefined;
}

function expected(state: Map<Id, Mounted>, url: string) {
  const gives = (id: Id | undefined): boolean => {
    const m = id && state.get(id);
    if (!m || m.value === undefined) return false;
    return PLAIN.includes(id) ? m.on === url : m.under === under(url);
  };
  const depth = (id: Id) => (gives(PARENT[id]) ? 1 : 0);
  const winner = [...state.keys()]
    .filter(gives)
    .sort((a, b) => depth(b) - depth(a) || state.get(b)!.order - state.get(a)!.order)[0];
  const around = (["inner", "layout"] as const).find(gives);
  const link = (id: Id | undefined) =>
    slugOf(url) === undefined
      ? "/de/about"
      : `/de/${url.startsWith("/tag") ? "stichwort" : "artikel"}/` +
        ((id && state.get(id)!.value) ?? slugOf(url)) +
        url.slice(under(url)!.length).replace("comments", "kommentare");
  return { out: link(winner), in: link(around ?? winner) };
}

function tree(state: Map<Id, Mounted>) {
  const has = (id: Id) => state.has(id);
  const value = (id: Id) => {
    const v = state.get(id)!.value;
    return v === undefined ? undefined : de(v);
  };
  const plain = (id: Id) => has(id) && <LocaleParams key={id} value={value(id) ?? {}} />;
  const inside = (
    <>
      {has("inner") ? (
        <LocaleParams key="inner" value={value("inner")}>
          <Switch />
        </LocaleParams>
      ) : (
        <Switch key="bare" />
      )}
      {plain("page")}
    </>
  );
  return wrap(
    <>
      <Switch id="out" />
      {has("before") && (
        <LocaleParams key="before" value={value("before")}>
          x
        </LocaleParams>
      )}
      {has("layout") && (
        <LocaleParams key="layout" value={value("layout")}>
          {inside}
        </LocaleParams>
      )}
      {plain("after")}
    </>,
  );
}

/** A small generator with a seed, so a failure names the sequence that makes it. */
function random(seed: number) {
  let a = seed;
  return (n: number) => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % n;
  };
}

const BATCHES = Array.from({ length: 15 }, (_, i) => 1 + i * 10);

describe.each([false, true])("strict mode %s", (strict) => {
  // In small batches: one test of all of them is slow on a busy machine
  it.each(BATCHES)("every switcher follows the rule after every step: seeds from %i", (first) => {
    for (let seed = first; seed < first + 10; seed++) {
      const pick = random(seed);
      const state = new Map<Id, Mounted>();
      let url = URLS[0]!;
      let count = 0;
      const log: string[] = [];
      const mode = (children: React.ReactNode) =>
        strict ? <StrictMode>{children}</StrictMode> : children;
      act(() => nav.go(url));
      const view = render(mode(tree(state)));
      const mount = (id: Id) => {
        const value = PLAIN.includes(id) || pick(4) ? `v${++count}` : undefined;
        state.set(id, { value, order: ++count, under: under(url), on: url });
      };
      for (let step = 0; step < 14; step++) {
        const id = IDS[pick(IDS.length)]!;
        const parent = PARENT[id];
        const m = state.get(id);
        const op = pick(4);
        if (op === 0) {
          url = URLS[pick(URLS.length)]!;
          log.push(`go ${url}`);
          for (const [, other] of state) if (other.on !== url) other.on = undefined;
          act(() => nav.go(url));
        } else if (parent && !state.has(parent)) {
          continue;
        } else if (!m) {
          mount(id);
          log.push(`mount ${id} ${state.get(id)!.value}`);
        } else if (op === 1) {
          state.delete(id);
          for (const child of IDS) if (PARENT[child] === id) state.delete(child);
          log.push(`unmount ${id}`);
        } else {
          m.value = PLAIN.includes(id) || pick(4) ? `v${++count}` : undefined;
          m.on = url;
          if (PLAIN.includes(id)) m.order = ++count;
          log.push(`value ${id} ${m.value}`);
        }
        view.rerender(mode(tree(state)));
        const want = expected(state, url);
        const got = {
          out: shown("out"),
          in: state.has("layout") ? shown("in") : want.in,
        };
        expect(got, `seed ${seed}: ${log.join(", ")}`).toEqual(want);
      }
      view.unmount();
    }
  });
});
