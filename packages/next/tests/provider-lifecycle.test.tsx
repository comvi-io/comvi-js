/**
 * The lifecycle of the Next client boundary (lot 0d; owner's contract 27–30.11.2026):
 *
 * - a nested provider JOINS its ancestor's instance while its locale is the one that ancestor
 *   renders NOW, on every render; another locale is always isolated (an instance of its own),
 *   and a change of mode remounts the nested provider's subtree;
 * - only the provider that created an instance changes its locale; a joined one hands in
 *   catalogs only;
 * - plugins are set up after the provider commits and torn down when React disconnects its
 *   effects (Strict Mode, unmount); a render React discarded sets up nothing and loads nothing;
 *   the browser instance pins no namespace;
 * - one slot handed over by several providers: the later payload wins, and the inner one when
 *   they arrive together; a `null` slot from a joined provider keeps a catalog already in;
 * - `<I18nClientOptions>` forwards exactly `onError`, `plugins`, `loader`, `missing`;
 * - `detect()` is not set up in Next; `setLocale()` on a Next instance warns in development.
 *
 * Work is counted (setups, teardowns, loader calls, mounts), never timed.
 */
import { Component, StrictMode, Suspense, useEffect, useState, type ReactNode } from "react";
import { act, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useI18n, type I18n, type I18nError, type Plugin } from "@comvi/react";
import { detect, persist } from "@comvi/core/plugins";
import { devtools } from "@comvi/core/devtools";
import type { Handover } from "@comvi/core/ssr";
import { I18nProvider as Boundary } from "../src/client/I18nProvider";
import { I18nClientOptions } from "../src/client/I18nClientOptions";

const payload = (locale: string, catalogs: Handover["catalogs"]): Handover => ({
  locale,
  timeZone: "UTC",
  serverNow: 0,
  catalogs,
});

/** A plugin that counts its setups and teardowns, and the instances it was set up on. */
const counting = () => {
  const n = { setups: 0, teardowns: 0, on: [] as I18n[] };
  const plugin: Plugin = {
    name: "count",
    setup: (i) => {
      n.setups++;
      n.on.push(i);
      return () => void n.teardowns++;
    },
  };
  return { n, plugin, live: () => n.setups - n.teardowns };
};

/** Every component that renders it records the instance and the locale it reads. */
const seen = new Map<string, [I18n, string]>();
function Probe({ id, ns = "default", k }: { id: string; ns?: string; k: string }) {
  const { t, i18n, locale, isReady, isFetching } = useI18n(ns);
  seen.set(id, [i18n, locale]);
  return (
    <p data-testid={id} data-ready={String(isReady)} data-fetching={String(isFetching)}>
      {`${locale}|${t(k)}`}
    </p>
  );
}
const text = (id: string) => screen.getByTestId(id).textContent;

/** Writes to `document.cookie` (the accessor lives on a prototype of `document`). */
const cookieWrites = () => {
  let p: object | null = document;
  while (p && !Object.getOwnPropertyDescriptor(p, "cookie")) p = Object.getPrototypeOf(p);
  return vi.spyOn(p as Document, "cookie", "set");
};

const warnings = () => vi.spyOn(console, "warn").mockImplementation(() => {});
const warned = (spy: ReturnType<typeof warnings>, part: string) =>
  spy.mock.calls.filter((c) => String(c[0]).includes(part));

class Catch extends Component<{ children: ReactNode }, { error?: unknown }> {
  state: { error?: unknown } = {};
  static getDerivedStateFromError(error: unknown) {
    return { error };
  }
  render() {
    return this.state.error ? (
      <i data-testid="caught">{String(this.state.error)}</i>
    ) : (
      this.props.children
    );
  }
}

beforeEach(() => {
  seen.clear();
  window.__COMVI__ = [];
  document.cookie = "comvi_locale=; max-age=0; path=/";
});
afterEach(() => {
  window.__COMVI__ = [];
});

const both = { default: { en: { hi: "Hi" }, de: { hi: "Hallo" } } };

/** Local state under a provider: set to "kept" by `bump`, back to "initial" after a remount. */
const local = { bump: (_: string) => {} };
function Stateful({ id }: { id: string }) {
  const [v, setV] = useState("initial");
  local.bump = setV;
  return <i data-testid={id}>{v}</i>;
}

describe("a nested provider re-decides on every render (rule 1–3)", () => {
  it("D1: root en, a nested provider en→de: it isolates; the root's locale, its sibling and the cookie do not change", async () => {
    const writes = cookieWrites();
    const tree = (child: string) => (
      <I18nClientOptions plugins={[persist()]}>
        <Boundary payload={payload("en", both)}>
          <Probe id="sibling" k="hi" />
          <Boundary payload={payload(child, { default: { [child]: both.default[child as "en"] } })}>
            <Probe id="child" k="hi" />
            <Stateful id="state" />
          </Boundary>
        </Boundary>
      </I18nClientOptions>
    );
    const { rerender } = render(tree("en"));
    await act(async () => {});
    const root = seen.get("sibling")![0];
    writes.mockClear();
    await act(async () => local.bump("kept"));
    await act(async () => rerender(tree("de")));
    await act(async () => {});
    // join → own: the subtree remounted, its local state reset.
    expect(text("state")).toBe("initial");
    expect(text("child")).toBe("de|Hallo");
    expect(text("sibling")).toBe("en|Hi");
    expect(root.locale).toBe("en");
    expect(seen.get("child")![0]).not.toBe(root);
    expect(writes).toHaveBeenCalledTimes(0);
  });

  it("D2: a nested provider de→en joins the layout's instance; one plugin registration lives (the outermost provider's)", async () => {
    const { plugin, live } = counting();
    const tree = (child: string) => (
      <I18nClientOptions plugins={[plugin]}>
        <Boundary payload={payload("en", both)}>
          <Probe id="layout" k="hi" />
          <Boundary payload={payload(child, { default: { [child]: both.default[child as "en"] } })}>
            <Probe id="child" k="hi" />
            <Stateful id="state" />
          </Boundary>
        </Boundary>
      </I18nClientOptions>
    );
    const { rerender } = render(tree("de"));
    await act(async () => {});
    // The isolated nested owner gets no plugin (lot 0e item 4).
    expect(live()).toBe(1);
    const isolated = seen.get("child")![0];
    expect(isolated).not.toBe(seen.get("layout")![0]);
    await act(async () => local.bump("kept"));
    await act(async () => rerender(tree("en")));
    await act(async () => {});
    // own → join: the subtree remounted, its local state reset.
    expect(text("state")).toBe("initial");
    expect(text("child")).toBe("en|Hi");
    expect(seen.get("child")![0]).toBe(seen.get("layout")![0]);
    expect(live()).toBe(1);
  });

  it("D3: the root en→de while a nested provider stays en: two instances, the nested one renders English; plugins only on the root's", async () => {
    const { plugin, live } = counting();
    const child = { default: { en: { hi: "Hi" } } };
    const tree = (root: string) => (
      <I18nClientOptions plugins={[plugin]}>
        <Boundary payload={payload(root, both)}>
          <Probe id="layout" k="hi" />
          <Boundary payload={payload("en", child)}>
            <Probe id="child" k="hi" />
            <Stateful id="state" />
          </Boundary>
        </Boundary>
      </I18nClientOptions>
    );
    const { rerender } = render(tree("en"));
    await act(async () => {});
    await act(async () => local.bump("kept"));
    await act(async () => rerender(tree("de")));
    await act(async () => {});
    // The ancestor moved: the nested one isolates (join → own), its subtree remounted.
    expect(text("state")).toBe("initial");
    expect(live()).toBe(1);
    expect(text("layout")).toBe("de|Hallo");
    expect(text("child")).toBe("en|Hi");
    expect(seen.get("child")![0]).not.toBe(seen.get("layout")![0]);
  });

  it("D4: a whole-app switch (both payloads en→de in one render) remounts nothing and sets up nothing again", async () => {
    const { n, plugin } = counting();
    let mounts = 0;
    let bump: (v: string) => void = () => {};
    function Page() {
      const [v, setV] = useState("initial");
      bump = setV;
      useEffect(() => void mounts++, []);
      return <p data-testid="state">{v}</p>;
    }
    const tree = (l: string) => (
      <I18nClientOptions plugins={[plugin]}>
        <Boundary payload={payload(l, { default: { [l]: both.default[l as "en"] } })}>
          <Probe id="layout" k="hi" />
          <Boundary payload={payload(l, { page: { [l]: { title: l } } })}>
            <Page />
            <Probe id="page" ns="page" k="title" />
          </Boundary>
        </Boundary>
      </I18nClientOptions>
    );
    const { rerender } = render(tree("en"));
    await act(async () => {});
    await act(async () => bump("kept"));
    await act(async () => rerender(tree("de")));
    await act(async () => {});
    expect(text("page")).toBe("de|de");
    expect(text("layout")).toBe("de|Hallo");
    expect(text("state")).toBe("kept");
    expect(mounts).toBe(1);
    expect(n.setups).toBe(1);
  });
});

describe("plugins run between commit and disconnect (rule 5–6)", () => {
  it("D5: devtools() over N mount/unmount cycles: one queue entry while mounted, none after", async () => {
    for (let c = 0; c < 3; c++) {
      const { unmount } = render(
        <I18nClientOptions plugins={[devtools()]}>
          <Boundary payload={payload("en", both)}>
            <Probe id="p" k="hi" />
          </Boundary>
        </I18nClientOptions>,
      );
      await act(async () => {});
      expect(window.__COMVI__).toHaveLength(1);
      unmount();
      expect(window.__COMVI__).toHaveLength(0);
    }
  });

  it("D6: <StrictMode>: one live registration while mounted, none after; one devtools entry; every setup and cleanup on the provider's instance", async () => {
    const { n, plugin, live } = counting();
    const cleaned: I18n[] = [];
    const recording: Plugin = {
      name: "rec",
      setup: (i) => () => void cleaned.push(i),
    };
    const { unmount } = render(
      <StrictMode>
        <I18nClientOptions plugins={[plugin, recording, devtools()]}>
          <Boundary payload={payload("en", both)}>
            <Probe id="p" k="hi" />
          </Boundary>
        </I18nClientOptions>
      </StrictMode>,
    );
    await act(async () => {});
    expect(live()).toBe(1);
    expect(window.__COMVI__).toHaveLength(1);
    const own = seen.get("p")![0];
    // Strict Mode disconnected and reconnected the effects: two setups, one cleanup so far,
    // all on the instance the subtree renders (no second instance was created for it).
    expect(n.setups).toBe(2);
    expect(n.on).toEqual([own, own]);
    expect(cleaned).toEqual([own]);
    expect(window.__COMVI__![0].i).toBe(own);
    unmount();
    expect(live()).toBe(0);
    expect(cleaned).toEqual([own, own]);
    expect(window.__COMVI__).toHaveLength(0);
  });

  it("D7: a render that never commits (a child suspended forever) sets up nothing and loads nothing", async () => {
    const { n, plugin } = counting();
    const loader = vi.fn(async () => ({}));
    const Never = (): never => {
      throw new Promise(() => {});
    };
    render(
      <Suspense fallback={<i data-testid="fallback">…</i>}>
        <I18nClientOptions plugins={[plugin, devtools()]} loader={loader}>
          <Boundary payload={payload("en", { account: { en: {} } })}>
            <Probe id="p" k="hi" />
            <Never />
          </Boundary>
        </I18nClientOptions>
      </Suspense>,
    );
    await act(async () => {});
    expect(screen.getByTestId("fallback")).toBeTruthy();
    expect(n.setups).toBe(0);
    expect(loader).toHaveBeenCalledTimes(0);
    expect(window.__COMVI__).toHaveLength(0);
  });

  it("D8: a loader and a payload without `default`: nothing loads before commit; after it, one call per pair a component holds", async () => {
    const loader = vi.fn(async () => ({ hi: "loaded" }));
    const atRender: number[] = [];
    const Spy = () => (atRender.push(loader.mock.calls.length), null);
    render(
      <I18nClientOptions loader={loader}>
        <Boundary payload={payload("en", { account: { en: { title: "Account" } } })}>
          <Spy />
          <Probe id="p" k="hi" />
        </Boundary>
      </I18nClientOptions>,
    );
    expect(atRender).toEqual([0]);
    await act(async () => {});
    expect(text("p")).toBe("en|loaded");
    expect(loader.mock.calls.map((c) => (c as unknown[]).slice(0, 2))).toEqual([["en", "default"]]);
  });

  it("D17: a plugin that throws in setup as the second: the first one's teardown runs once", async () => {
    const { n, plugin } = counting();
    const bad: Plugin = {
      name: "bad",
      setup: () => {
        throw Error("boom");
      },
    };
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(
      <Catch>
        <I18nClientOptions plugins={[plugin, bad]}>
          <Boundary payload={payload("en", both)}>
            <Probe id="p" k="hi" />
          </Boundary>
        </I18nClientOptions>
      </Catch>,
    );
    await act(async () => {});
    expect(screen.getByTestId("caught").textContent).toContain("boom");
    expect(n.setups).toBe(1);
    expect(n.teardowns).toBe(1);
  });

  it("D21: an async setup (JS or a cast) throws in development, naming the plugin; the first one's teardown runs once; nothing is thrown later", async () => {
    const { n, plugin } = counting();
    const async = { name: "async", setup: async () => {} } as unknown as Plugin;
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    try {
      render(
        <Catch>
          <I18nClientOptions plugins={[plugin, async]}>
            <Boundary payload={payload("en", both)}>
              <Probe id="p" k="hi" />
            </Boundary>
          </I18nClientOptions>
        </Catch>,
      );
      await act(async () => {});
      expect(screen.getByTestId("caught").textContent).toBe(
        'TypeError: [@comvi/next] plugin "async": setup() returned a promise; it must return the teardown function (or nothing) synchronously',
      );
      expect(n.setups).toBe(1);
      expect(n.teardowns).toBe(1);
      expect(() => vi.runOnlyPendingTimers()).not.toThrow();
    } finally {
      vi.useRealTimers();
    }
  });

  it("D21: an async setup that rejects after an await: the TypeError only, no unhandled rejection", async () => {
    // Vitest's own listeners would fail the run instead of this test: set aside meanwhile.
    const theirs = process.listeners("unhandledRejection");
    process.removeAllListeners("unhandledRejection");
    const unhandled: unknown[] = [];
    const ours = (reason: unknown) => unhandled.push(reason);
    process.on("unhandledRejection", ours);
    try {
      const rejects = {
        name: "rejects",
        setup: async () => {
          await Promise.resolve();
          throw new Error("setup failed later");
        },
      } as unknown as Plugin;
      vi.spyOn(console, "error").mockImplementation(() => {});
      render(
        <Catch>
          <I18nClientOptions plugins={[rejects]}>
            <Boundary payload={payload("en", both)}>
              <Probe id="p" k="hi" />
            </Boundary>
          </I18nClientOptions>
        </Catch>,
      );
      await act(async () => {});
      expect(screen.getByTestId("caught").textContent).toContain(
        'plugin "rejects": setup() returned a promise',
      );
      // Node reports an unhandled rejection once the microtasks drain: two macrotasks later.
      await new Promise((r) => setTimeout(r));
      await new Promise((r) => setTimeout(r));
      expect(unhandled).toEqual([]);
    } finally {
      process.off("unhandledRejection", ours);
      for (const l of theirs) process.on("unhandledRejection", l);
    }
  });

  it.each([
    ["`{ then: true }`", { then: true }],
    [
      "a thenable whose then() throws",
      {
        then() {
          throw new Error("then failed");
        },
      },
    ],
    [
      "a rejected promise whose own `catch` is undefined",
      () => Object.assign(Promise.reject(new Error("setup failed")), { catch: undefined }),
    ],
    [
      "an object whose `then` getter throws",
      () =>
        Object.defineProperty({}, "then", {
          get() {
            throw new Error("then getter failed");
          },
        }),
    ],
  ])(
    "D21: a setup that returns %s gets the named TypeError; the first one's teardown runs once; no unhandled rejection",
    async (_label, result) => {
      const theirs = process.listeners("unhandledRejection");
      process.removeAllListeners("unhandledRejection");
      const unhandled: unknown[] = [];
      const ours = (reason: unknown) => unhandled.push(reason);
      process.on("unhandledRejection", ours);
      try {
        const { n, plugin } = counting();
        const odd = {
          name: "odd",
          setup: () => (typeof result == "function" ? result() : result),
        } as unknown as Plugin;
        vi.spyOn(console, "error").mockImplementation(() => {});
        render(
          <Catch>
            <I18nClientOptions plugins={[plugin, odd]}>
              <Boundary payload={payload("en", both)}>
                <Probe id="p" k="hi" />
              </Boundary>
            </I18nClientOptions>
          </Catch>,
        );
        await act(async () => {});
        expect(screen.getByTestId("caught").textContent).toBe(
          'TypeError: [@comvi/next] plugin "odd": setup() returned a promise; it must return the teardown function (or nothing) synchronously',
        );
        expect(n.setups).toBe(1);
        expect(n.teardowns).toBe(1);
        await new Promise((r) => setTimeout(r));
        await new Promise((r) => setTimeout(r));
        expect(unhandled).toEqual([]);
      } finally {
        process.off("unhandledRejection", ours);
        for (const l of theirs) process.on("unhandledRejection", l);
      }
    },
  );

  it("D22: a teardown that is a function with a `then` (a callable mock) is no promise: no throw, and it runs", async () => {
    const down = Object.assign(vi.fn(), { then: () => {} });
    const mock: Plugin = { name: "mock", setup: () => down };
    const { unmount } = render(
      <I18nClientOptions plugins={[mock]}>
        <Boundary payload={payload("en", both)}>
          <Probe id="p" k="hi" />
        </Boundary>
      </I18nClientOptions>,
    );
    await act(async () => {});
    expect(text("p")).toBe("en|Hi");
    unmount();
    expect(down).toHaveBeenCalledTimes(1);
  });
});

describe("one slot handed over by several providers (rule 8–10)", () => {
  const overlap = (root: Handover["catalogs"], child: Handover["catalogs"]) => (
    <Boundary payload={payload("en", root)}>
      <Probe id="sibling" k="hi" />
      <Boundary payload={payload("en", child)}>
        <Probe id="child" k="hi" />
      </Boundary>
    </Boundary>
  );
  const r1 = { default: { en: { hi: "old" } } };
  const c1 = { default: { en: { hi: "new" } } };
  const c2 = { default: { en: { hi: "new2" } } };

  it("D9: at mount the inner provider's slot wins, in its subtree and in the layout sibling", async () => {
    render(overlap(r1, c1));
    await act(async () => {});
    expect([text("sibling"), text("child")]).toEqual(["en|new", "en|new"]);
  });

  it("D10: both payloads new in one render (router.refresh()): the inner one wins everywhere", async () => {
    const { rerender } = render(overlap(r1, c1));
    await act(async () => {});
    await act(async () => rerender(overlap({ default: { en: { hi: "old2" } } }, c2)));
    await act(async () => {});
    expect([text("sibling"), text("child")]).toEqual(["en|new2", "en|new2"]);
  });

  it("D11: a later payload for the root alone wins (the child's is the same object)", async () => {
    const { rerender } = render(overlap(r1, c2));
    await act(async () => {});
    await act(async () => rerender(overlap({ default: { en: { hi: "root3" } } }, c2)));
    await act(async () => {});
    expect([text("sibling"), text("child")]).toEqual(["en|root3", "en|root3"]);
  });

  it("D12: `null` from a joined provider over a catalog in place: nothing is dropped, nothing fails", async () => {
    const codes: string[] = [];
    const onError = (e: I18nError) => void codes.push(`${e.code}:${e.locale}:${e.ns}`);
    const tree = (
      <I18nClientOptions onError={onError}>
        <Boundary payload={payload("en", { default: { en: { hi: "Hi" } } })}>
          <Probe id="sibling" k="hi" />
          <Boundary payload={payload("en", { default: { en: null } })}>
            <Probe id="child" k="hi" />
          </Boundary>
        </Boundary>
      </I18nClientOptions>
    );
    // The server render (and so the hydration) agrees with the commit.
    expect(renderToString(tree)).not.toContain("|hi<");
    render(tree);
    expect([text("sibling"), text("child")]).toEqual(["en|Hi", "en|Hi"]);
    await act(async () => {});
    expect([text("sibling"), text("child")]).toEqual(["en|Hi", "en|Hi"]);
    expect(codes.filter((c) => c.startsWith("load_failed"))).toEqual([]);
  });

  it("D13: `null` from a joined provider with no catalog: the pair is failed, not loading, not requested", async () => {
    const loader = vi.fn(async () => ({ title: "x" }));
    render(
      <I18nClientOptions loader={loader}>
        <Boundary payload={payload("en", { default: { en: {} } })}>
          <Boundary payload={payload("en", { account: { en: null } })}>
            <Probe id="child" ns="account" k="title" />
          </Boundary>
        </Boundary>
      </I18nClientOptions>,
    );
    const el = () => screen.getByTestId("child");
    expect([el().dataset.ready, el().dataset.fetching]).toEqual(["false", "false"]);
    await act(async () => {});
    expect([el().dataset.ready, el().dataset.fetching]).toEqual(["false", "false"]);
    expect(loader.mock.calls.filter((c) => (c as unknown[])[1] === "account")).toEqual([]);
  });

  it("D16: unmounting a joined provider keeps the catalogs it handed in", async () => {
    const tree = (open: boolean) => (
      <Boundary payload={payload("en", { default: { en: { hi: "Hi" } } })}>
        <Probe id="layout" k="hi" />
        {open && (
          <Boundary payload={payload("en", { account: { en: { title: "Account" } } })}>
            <Probe id="page" ns="account" k="title" />
          </Boundary>
        )}
      </Boundary>
    );
    const { rerender } = render(tree(true));
    await act(async () => {});
    const root = seen.get("layout")![0];
    await act(async () => rerender(tree(false)));
    await act(async () => {});
    expect(root.t("title", { ns: "account" } as never)).toBe("Account");
  });
});

describe("<I18nClientOptions> forwards exactly onError, plugins, loader, missing (rule 11)", () => {
  it("D14: `fallbackLocale` is not forwarded; development warns once, naming it", async () => {
    const warn = warnings();
    const tree = (id: string) => (
      <I18nClientOptions {...({ fallbackLocale: "en" } as object)}>
        <Boundary payload={payload("de", { default: { de: {}, en: { hi: "Hi" } } })}>
          <Probe id={id} k="hi" />
        </Boundary>
      </I18nClientOptions>
    );
    // Two owners, two option components: the warning is shown once per page load.
    render(tree("p"));
    render(tree("q"));
    await act(async () => {});
    expect(text("p")).toBe("de|hi");
    expect(text("q")).toBe("de|hi");
    expect(warned(warn, "fallbackLocale")).toHaveLength(1);
  });

  it("D15: `namespaces` is not forwarded: nothing loads for it", async () => {
    const loader = vi.fn(async () => ({}));
    vi.spyOn(console, "warn").mockImplementation(() => {});
    render(
      <I18nClientOptions loader={loader} {...({ namespaces: ["x"] } as object)}>
        <Boundary payload={payload("en", { default: { en: {} } })}>
          <Probe id="p" k="hi" />
        </Boundary>
      </I18nClientOptions>,
    );
    await act(async () => {});
    expect(loader.mock.calls.filter((c) => (c as unknown[])[1] === "x")).toEqual([]);
  });
});

describe("a lazy namespace without `loading` / `suspense` (rule 12's safety net)", () => {
  it("D18: useI18n('checkout') with a client loader: first isLoading, then the text; one load", async () => {
    let resolve!: (v: object) => void;
    const loader = vi.fn((_l: string, ns: string) =>
      ns === "checkout" ? new Promise<object>((r) => (resolve = r)) : Promise.resolve({}),
    );
    const states: string[] = [];
    function Checkout() {
      const { t, isLoading } = useI18n("checkout");
      states.push(isLoading ? "loading" : t("pay"));
      return <p data-testid="checkout">{isLoading ? "…" : t("pay")}</p>;
    }
    render(
      <I18nClientOptions loader={loader}>
        <Boundary payload={payload("en", { default: { en: {} } })}>
          <Checkout />
        </Boundary>
      </I18nClientOptions>,
    );
    expect(states[0]).toBe("loading");
    await act(async () => {});
    await act(async () => resolve({ pay: "Pay" }));
    expect(text("checkout")).toBe("Pay");
    expect(loader).toHaveBeenCalledTimes(1);
    expect(loader.mock.calls[0].slice(0, 2)).toEqual(["en", "checkout"]);
  });
});

describe("the locale is Next's (rule 13–14)", () => {
  it("D19: detect() with a cookie of another locale: the page keeps the server's locale; development warns once", async () => {
    const warn = warnings();
    document.cookie = "comvi_locale=de; path=/";
    const tree = (id: string) => (
      <I18nClientOptions plugins={[detect({ locales: ["en", "de"] })]}>
        <Boundary payload={payload("en", both)}>
          <Probe id={id} k="hi" />
        </Boundary>
      </I18nClientOptions>
    );
    // Two owners, each with detect(): the warning is shown once per page load.
    render(tree("p"));
    render(tree("q"));
    await act(async () => {});
    expect(text("p")).toBe("en|Hi");
    expect(seen.get("p")![0].locale).toBe("en");
    expect(seen.get("q")![0].locale).toBe("en");
    expect(seen.get("q")![0]).not.toBe(seen.get("p")![0]);
    expect(warned(warn, "detect()")).toHaveLength(1);
    expect(warned(warn, "detect()")[0]![0]).toBe(
      "[@comvi/next] detect() is not set up in Next.js: the locale is the URL's, detected in middleware (`createMiddleware({ ...routing, localeDetection })`). persist() and devtools() work as usual.",
    );
  });

  it("D20: setLocale() on the owner's instance warns once; a nested provider of the old locale isolates on it", async () => {
    const warn = warnings();
    render(
      <Boundary payload={payload("en", both)}>
        <Probe id="layout" k="hi" />
        <Boundary payload={payload("en", { page: { en: { title: "Page" } } })}>
          <Probe id="page" ns="page" k="title" />
        </Boundary>
      </Boundary>,
    );
    await act(async () => {});
    const root = seen.get("layout")![0];
    await act(async () => void (await root.setLocale("de")));
    await act(async () => void (await root.setLocale("en")));
    await act(async () => void (await root.setLocale("de")));
    await act(async () => {});
    expect(warned(warn, "setLocale()")).toHaveLength(1);
    expect(text("layout")).toBe("de|Hallo");
    expect(text("page")).toBe("en|Page");
    expect(seen.get("page")![0]).not.toBe(root);
  });
});
