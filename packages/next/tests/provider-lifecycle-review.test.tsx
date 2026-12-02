/**
 * The Next client boundary, second review round (lot 0e): each case is one defect the review
 * found in the lot 0d contract, reproduced red before its fix.
 *
 * - a joined boundary's `null` keeps a catalog in place below ANY provider of that instance,
 *   a plain client `<I18nProvider>` too (rule 9);
 * - a joined page's failure committed in a whole-app switch is not retried by the owner's
 *   switch in the same commit (rule 9);
 * - a payload back to the published locale supersedes the handover's switch still in flight;
 * - plugins of `<I18nClientOptions>` are set up on the OUTERMOST provider's instance only;
 * - plugins are set up before descendants' passive effects (their loads, their switches);
 * - the built-in `detect()` is left out by its identity, not by its name;
 * - construction reports of an owner reach `onError` from its render (a documented limit).
 *
 * Work is counted (loader calls, cookie writes, setups), never timed.
 */
import { StrictMode, Suspense, useEffect, useLayoutEffect } from "react";
import { act, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { hydrateRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createI18n,
  I18nProvider as ReactProvider,
  useI18n,
  type I18n,
  type I18nError,
  type Plugin,
} from "@comvi/react";
import { detect, persist } from "@comvi/core/plugins";
import type { Handover } from "@comvi/core/ssr";
import { core } from "@comvi/core/internal";
import { I18nProvider as Boundary } from "../src/client/I18nProvider";
import { I18nClientOptions } from "../src/client/I18nClientOptions";

const payload = (locale: string, catalogs: Handover["catalogs"]): Handover => ({
  locale,
  timeZone: "UTC",
  serverNow: 0,
  catalogs,
});

const seen = new Map<string, I18n>();
function Probe({ id, ns = "default", k }: { id: string; ns?: string; k: string }) {
  const { t, i18n, locale, isReady, isFetching } = useI18n(ns);
  seen.set(id, i18n);
  return (
    <p data-testid={id} data-ready={String(isReady)} data-fetching={String(isFetching)}>
      {`${locale}|${t(k)}`}
    </p>
  );
}
const text = (id: string) => screen.getByTestId(id).textContent;

/** The cookie strings written to `document.cookie`. */
const cookieWrites = () => {
  let p: object | null = document;
  while (p && !Object.getOwnPropertyDescriptor(p, "cookie")) p = Object.getPrototypeOf(p);
  return vi.spyOn(p as Document, "cookie", "set");
};
const written = (spy: ReturnType<typeof cookieWrites>) =>
  spy.mock.calls.map((c) => String(c[0]).split(";")[0]);

/** A loader whose requests wait for the test: `answer("de:lazy", {...})`. */
const held = () => {
  type Cat = Record<string, string>;
  const pending = new Map<string, (c: Cat) => void>();
  const load = vi.fn(
    (l: string, n: string) => new Promise<Cat>((y) => pending.set(`${l}:${n}`, y)),
  );
  const answer = (k: string, c: Cat = {}) =>
    act(async () => {
      pending.get(k)!(c);
      pending.delete(k);
      for (let i = 0; i < 20; i++) await Promise.resolve();
    });
  return { load, answer, pending };
};
const calls = (load: { mock: { calls: unknown[][] } }, l: string, n: string) =>
  load.mock.calls.filter((c) => c[0] === l && c[1] === n).length;

const counting = () => {
  const on: I18n[] = [];
  const plugin: Plugin = { name: "count", setup: (i) => void on.push(i) };
  return { on, plugin };
};

beforeEach(() => {
  seen.clear();
  document.cookie = "comvi_locale=; max-age=0; path=/";
});
afterEach(() => {
  window.__COMVI__ = [];
});

describe("a joined `null` below a plain client provider (item 1)", () => {
  it("keeps the parent's catalog in the render and at commit, and reports no failure", async () => {
    const codes: string[] = [];
    const browser = createI18n({
      locale: "en",
      catalogs: { default: { en: { hi: "Hi" } } },
      onError: (e: I18nError) => void codes.push(e.code),
    });
    render(
      <ReactProvider i18n={browser}>
        <Probe id="outer" k="hi" />
        <Boundary payload={payload("en", { default: { en: null } })}>
          <Probe id="child" k="hi" />
        </Boundary>
      </ReactProvider>,
    );
    expect([text("outer"), text("child")]).toEqual(["en|Hi", "en|Hi"]);
    await act(async () => {});
    expect([text("outer"), text("child"), browser.t("hi")]).toEqual(["en|Hi", "en|Hi", "Hi"]);
    expect(seen.get("child")).toBe(browser);
    expect(codes).not.toContain("load_failed");
  });
});

describe("a joined `null` below a plain client provider, hydrated (items 1 and 13)", () => {
  it("hydrates the parent's text from real server HTML; nothing recovers, the slot stays, nothing loads", async () => {
    const loader = vi.fn(async () => ({ hi: "Loaded" }));
    const make = () =>
      createI18n({
        locale: "en",
        catalogs: { default: { en: { hi: "Initial" } } },
        loader,
        onError: () => {},
      });
    const child = payload("en", { default: { en: null } });
    const ui = (i: I18n) => (
      <ReactProvider i18n={i}>
        <Probe id="outer" k="hi" />
        <Boundary payload={child}>
          <Probe id="child" k="hi" />
        </Boundary>
      </ReactProvider>
    );
    const html = renderToString(ui(make()));
    expect(html.match(/en\|Initial/g)).toHaveLength(2);
    const container = document.createElement("div");
    container.innerHTML = html;
    document.body.append(container);
    const recovered: unknown[] = [];
    const browser = make();
    let root!: ReturnType<typeof hydrateRoot>;
    await act(async () => {
      root = hydrateRoot(container, ui(browser), {
        onRecoverableError: (e) => void recovered.push(e),
      });
    });
    await act(async () => {});
    expect(recovered).toEqual([]);
    expect(container.innerHTML).toBe(html);
    expect(browser.t("hi")).toBe("Initial");
    expect(loader).toHaveBeenCalledTimes(0);
    act(() => root.unmount());
    container.remove();
  });
});

describe("a whole-app switch with a joined page's failure (item 2)", () => {
  it("D13 switched: the page's `null` for the new locale is not requested by the owner's switch", async () => {
    const loader = vi.fn(async () => ({ title: "x" }));
    const tree = (l: string) => (
      <I18nClientOptions loader={loader}>
        <Boundary payload={payload(l, { default: { [l]: {} } })}>
          <Boundary payload={payload(l, { account: { [l]: null } })}>
            <Probe id="child" ns="account" k="title" />
          </Boundary>
        </Boundary>
      </I18nClientOptions>
    );
    const { rerender } = render(tree("en"));
    await act(async () => {});
    await act(async () => rerender(tree("de")));
    await act(async () => {});
    const el = screen.getByTestId("child");
    expect(seen.get("child")!.locale).toBe("de");
    expect([el.dataset.ready, el.dataset.fetching]).toEqual(["false", "false"]);
    expect(calls(loader, "de", "account")).toBe(0);
    expect(calls(loader, "en", "account")).toBe(0);
  });
});

describe("a payload back to the published locale (item 3)", () => {
  it("supersedes the switch in flight: the old load lands under the English route without switching", async () => {
    const { load, answer } = held();
    const writes = cookieWrites();
    const en = () => ({ default: { en: { hi: "Hi" } }, lazy: { en: { x: "X" } } });
    const tree = (l: string, c: Handover["catalogs"]) => (
      <I18nClientOptions loader={load} plugins={[persist()]}>
        <Boundary payload={payload(l, c)}>
          <Probe id="p" ns="lazy" k="x" />
        </Boundary>
      </I18nClientOptions>
    );
    const { rerender } = render(tree("en", en()));
    await act(async () => {});
    const i = seen.get("p")!;
    await act(async () => rerender(tree("de", { default: { de: { hi: "Hallo" } } })));
    await act(async () => {});
    expect(calls(load, "de", "lazy")).toBe(1);
    // Back to English before the German load answers: a new payload object of the published locale.
    await act(async () => rerender(tree("en", en())));
    await act(async () => {});
    await answer("de:lazy", { x: "Y" });
    await act(async () => {});
    expect(i.locale).toBe("en");
    expect(text("p")).toBe("en|X");
    expect(written(writes)).not.toContain("comvi_locale=de");
  });
});

describe("plugins survive setup → teardown → setup (D6b, moved here: lot 0e item 13)", () => {
  it("D6b: <StrictMode> runs setup → teardown → setup on one instance: persist() writes a switch once, nothing after unmount, through the public setLocale()", async () => {
    const writes = cookieWrites();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const tree = (l: string) => (
      <StrictMode>
        <I18nClientOptions plugins={[persist()]}>
          <Boundary payload={payload(l, { default: { en: { hi: "Hi" }, de: { hi: "Hallo" } } })}>
            <Probe id="p" k="hi" />
          </Boundary>
        </I18nClientOptions>
      </StrictMode>
    );
    const { rerender, unmount } = render(tree("en"));
    await act(async () => {});
    const root = seen.get("p")!;
    writes.mockClear();
    // A switch as Next makes it: a payload of another locale.
    await act(async () => rerender(tree("de")));
    await act(async () => {});
    expect(root.locale).toBe("de");
    expect(written(writes)).toEqual(["comvi_locale=de"]);
    unmount();
    // After unmount the instance lives on (a held reference) with its plugins torn down.
    await root.setLocale("en");
    expect(root.locale).toBe("en");
    expect(written(writes)).toEqual(["comvi_locale=de"]);
  });
});

describe("plugins belong to the outermost provider (item 4)", () => {
  it("root en, an isolated nested preview fr→it: no cookie write, no plugin set up on the nested instance", async () => {
    const writes = cookieWrites();
    const { on, plugin } = counting();
    const tree = (l: string) => (
      <I18nClientOptions plugins={[persist(), plugin]}>
        <Boundary payload={payload("en", { default: { en: { hi: "Hi" } } })}>
          <Probe id="root" k="hi" />
          <Boundary payload={payload(l, { default: { [l]: { hi: l } } })}>
            <Probe id="preview" k="hi" />
          </Boundary>
        </Boundary>
      </I18nClientOptions>
    );
    const { rerender } = render(tree("fr"));
    await act(async () => {});
    const nested = seen.get("preview")!;
    await act(async () => rerender(tree("it")));
    await act(async () => {});
    expect(text("preview")).toBe("it|it");
    expect(seen.get("preview")).toBe(nested);
    expect(nested.locale).toBe("it");
    expect(writes).toHaveBeenCalledTimes(0);
    expect(on).toEqual([seen.get("root")]);
  });
});

describe("plugins are set up before descendants' passive effects (item 5)", () => {
  it("a child that switches in its mount effect: persist() writes that switch", async () => {
    const writes = cookieWrites();
    function Switcher() {
      const { i18n } = useI18n();
      useEffect(() => void i18n.setLocale("de"), [i18n]);
      return null;
    }
    vi.spyOn(console, "warn").mockImplementation(() => {});
    render(
      <I18nClientOptions plugins={[persist()]}>
        <Boundary payload={payload("en", { default: { en: { hi: "Hi" }, de: { hi: "Hallo" } } })}>
          <Switcher />
        </Boundary>
      </I18nClientOptions>,
    );
    await act(async () => {});
    expect(written(writes)).toEqual(["comvi_locale=de"]);
  });

  it("a child that switches in its LAYOUT effect: persist() writes that switch too", async () => {
    const writes = cookieWrites();
    function Switcher() {
      const { i18n } = useI18n();
      useLayoutEffect(() => void i18n.setLocale("de"), [i18n]);
      return null;
    }
    vi.spyOn(console, "warn").mockImplementation(() => {});
    render(
      <I18nClientOptions plugins={[persist()]}>
        <Boundary payload={payload("en", { default: { en: { hi: "Hi" }, de: { hi: "Hallo" } } })}>
          <Switcher />
        </Boundary>
      </I18nClientOptions>,
    );
    await act(async () => {});
    expect(written(writes)).toEqual(["comvi_locale=de"]);
  });

  it("a child's lazy namespace: a plugin listening from setup sees its load start", async () => {
    const { load } = held();
    const starts: string[] = [];
    const spy: Plugin = {
      name: "spy",
      setup: (i) => i.on(() => void starts.push(...core(i).s().ld)),
    };
    render(
      <I18nClientOptions loader={load} plugins={[spy]}>
        <Boundary payload={payload("en", { default: { en: {} } })}>
          <Probe id="p" ns="lazy" k="x" />
        </Boundary>
      </I18nClientOptions>,
    );
    await act(async () => {});
    expect(calls(load, "en", "lazy")).toBe(1);
    expect(starts).toContain("en\0lazy");
  });
});

describe("plugin teardown order (release review R3, mutant q03)", () => {
  it("plugins are torn down in the reverse of their setup order", async () => {
    const log: string[] = [];
    const plugin = (name: string): Plugin => ({
      name,
      setup: () => {
        log.push(`up ${name}`);
        return () => void log.push(`down ${name}`);
      },
    });
    const { unmount } = render(
      <I18nClientOptions plugins={[plugin("a"), plugin("b"), plugin("c")]}>
        <Boundary payload={payload("en", { default: { en: { hi: "Hi" } } })}>
          <Probe id="p" k="hi" />
        </Boundary>
      </I18nClientOptions>,
    );
    await act(async () => {});
    unmount();
    expect(log).toEqual(["up a", "up b", "up c", "down c", "down b", "down a"]);
  });
});

describe("the built-in detector is recognised by identity, not name (item 6)", () => {
  it("a custom plugin named `detect` is set up", async () => {
    const { on } = counting();
    const mine: Plugin = { name: "detect", setup: (i) => void on.push(i) };
    vi.spyOn(console, "warn").mockImplementation(() => {});
    render(
      <I18nClientOptions plugins={[mine]}>
        <Boundary payload={payload("en", { default: { en: { hi: "Hi" } } })}>
          <Probe id="p" k="hi" />
        </Boundary>
      </I18nClientOptions>,
    );
    await act(async () => {});
    expect(on).toEqual([seen.get("p")]);
  });

  it("the built-in detector under another name is not set up", async () => {
    document.cookie = "comvi_locale=de; path=/";
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const renamed = { ...detect({ locales: ["en", "de"] }), name: "app-detector" };
    render(
      <I18nClientOptions plugins={[renamed]}>
        <Boundary payload={payload("en", { default: { en: { hi: "Hi" }, de: { hi: "Hallo" } } })}>
          <Probe id="p" k="hi" />
        </Boundary>
      </I18nClientOptions>,
    );
    await act(async () => {});
    expect(text("p")).toBe("en|Hi");
    expect(seen.get("p")!.locale).toBe("en");
  });
});

describe("construction reports of an owner (item 8: documented limit, not buffered)", () => {
  // Buffering them until the commit measured +41 B gzip on fw-next-client-default (budget for
  // the item: ~30 B), so the README states the limit instead: the owner's instance is created
  // in render, and what its construction reports (an invalid server `fallbackLocale`) reaches
  // `onError` from that render, also one React then discards. Nothing is set up or loaded.
  it("a render that never commits reports its construction errors, and sets up and loads nothing", async () => {
    const codes: string[] = [];
    const onError = (e: I18nError) => void codes.push(e.code);
    const loader = vi.fn(async () => ({}));
    const { on, plugin } = counting();
    const Never = (): never => {
      throw new Promise(() => {});
    };
    render(
      <Suspense fallback={null}>
        <I18nClientOptions onError={onError} loader={loader} plugins={[plugin]}>
          <Boundary
            payload={payload("en", { default: { en: {} } })}
            settings={{ fallbackLocale: "!!" }}
          >
            <Never />
          </Boundary>
        </I18nClientOptions>
      </Suspense>,
    );
    await act(async () => {});
    expect(codes.length).toBeGreaterThan(0);
    expect(new Set(codes)).toEqual(new Set(["invalid_locale"]));
    expect(on).toEqual([]);
    expect(loader).toHaveBeenCalledTimes(0);
  });
});
