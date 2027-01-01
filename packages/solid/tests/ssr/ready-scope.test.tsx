/**
 * Check 9 of the ready/loading scope (owner brief 2026-11-10) on a real server render: a server
 * render of `useI18n()` waits for the configured namespaces under a Suspense boundary (its flags
 * are rendered from them), and the browser, started from `handover()`, hydrates the same branch
 * with no mismatch and no request.
 */
import { hydrate } from "solid-js/web";
import { beforeAll, beforeEach, expect, it, vi } from "vitest";
import { createI18n, handover } from "../../src";
import { make, manualLoader, tick } from "../helpers";
import { Account, Global, Page } from "./app";

let server: typeof import("./render.server");
beforeAll(async () => {
  server = await import("./render.server");
}, 30_000);
beforeEach(() => {
  (globalThis as { _$HY?: unknown })._$HY = {
    events: [],
    completed: new WeakSet(),
    r: {},
    fe() {},
  };
});

it("9: default inline, nav in flight: the server waits for nav, the browser hydrates the same text", async () => {
  const OPTS = { locale: "en", timeZone: "UTC", namespaces: ["default", "nav"] };
  const s = createI18n({
    ...OPTS,
    catalogs: { default: { en: { hi: "Hi" } } },
    loader: async () => (await tick(), {}),
  });
  const html = await server.page(s, "global");
  expect(html).toContain("Hi");
  const payload = JSON.parse(JSON.stringify(handover(s)));
  const l = manualLoader();
  const { i18n } = make({ ...OPTS, loader: l.load, ...payload });
  const container = document.createElement("div");
  document.body.appendChild(container);
  container.innerHTML = html;
  const err = vi.spyOn(console, "error").mockImplementation(() => {});
  const dispose = hydrate(
    () => (
      <Page i18n={i18n}>
        <Global />
      </Page>
    ),
    container,
  );
  await tick();
  const errors = err.mock.calls.map((c) => String(c[0]));
  err.mockRestore();
  expect([container.textContent, errors, l.requested]).toEqual(["Hi", [], []]);
  dispose();
});

it("a server render waits for its own namespace only, not for an unrelated load in flight", async () => {
  const l = manualLoader();
  const { i18n } = make({ locale: "en", timeZone: "UTC", messages: { en: {} }, loader: l.load });
  await i18n.ready;
  const help = i18n.load("help"); // a prefetch nothing on this page reads
  let html: string | undefined;
  const page = server.page(i18n, "shop").then((v) => void (html = v));
  await tick();
  await l.answer("en:shop", { title: "Store" });
  await tick();
  await tick();
  expect([html, l.requested.includes("en:help")]).toEqual([
    '<p data-hk="00000000">Store</p>',
    true,
  ]);
  await l.answer("en:help");
  await Promise.all([help, page]);
  i18n.destroy();
});

it("a server render waiting on its namespace ends when the instance is destroyed", async () => {
  const l = manualLoader();
  const { i18n } = make({ locale: "en", timeZone: "UTC", messages: { en: {} }, loader: l.load });
  await i18n.ready;
  let html: string | undefined;
  const page = server.page(i18n, "shop").then((v) => void (html = v));
  await tick();
  i18n.destroy();
  await page;
  expect(html).toBe('<p data-hk="00000000">title</p>');
});

it("a server render whose plugin's switch fails waits for the `locale` option's catalog", async () => {
  const l = manualLoader();
  const { i18n } = make({
    locale: "en",
    timeZone: "UTC",
    namespaces: ["shop"],
    loader: l.load,
    plugins: [{ name: "switch", setup: (i) => void i.setLocale("uk") }],
  });

  const page = server.page(i18n, "shop");
  await tick();
  await l.fail("uk:shop");
  await l.answer("en:shop", { title: "Store" });

  expect(await page).toBe('<p data-hk="00000000">Store</p>');
  i18n.destroy();
});

it("a server render's wait follows a switch to the new locale and leaves no listener on the instance", async () => {
  const l = manualLoader();
  const { i18n } = make({
    locale: "en",
    timeZone: "UTC",
    messages: { en: {}, de: {} },
    loader: l.load,
  });
  await i18n.ready;
  const live = new Set<() => void>();
  const on = i18n.on;
  i18n.on = (f) => {
    live.add(f);
    const off = on(f);
    return () => (live.delete(f), off());
  };
  const page = server.page(i18n, "shop");
  await tick();
  // A switch aborts en:shop, the flight the wait's i18n.ready covered; de:shop then loads.
  void i18n.setLocale("de");
  await tick();
  await l.answer("de:shop", { title: "Laden" });
  expect(await page).toBe('<p data-hk="00000000">Laden</p>');
  expect(live.size).toBe(0);
  i18n.destroy();
});

it("a plugin's switch in the browser already loads a namespace the server failed → the server's branch, no mismatch; then loading", async () => {
  const OPTS = {
    locale: "en",
    fallbackLocale: "en",
    timeZone: "UTC",
    namespaces: ["default", "account"],
  };
  const s = createI18n({
    ...OPTS,
    onError() {},
    loader: async (_l, n) => {
      if (n == "account") throw new Error("down");
      return {};
    },
  });
  await s.ready;
  const html = await server.page(s, "account");
  const payload = JSON.parse(JSON.stringify(handover(s)));
  const l = manualLoader();
  const { i18n } = make({
    ...OPTS,
    loader: l.load,
    plugins: [{ name: "switch", setup: (i) => void i.setLocale("fr") }],
    ...payload,
  });
  const container = document.createElement("div");
  document.body.appendChild(container);
  container.innerHTML = html;
  const [p] = container.getElementsByTagName("p");
  const err = vi.spyOn(console, "error").mockImplementation(() => {});
  const dispose = hydrate(
    () => (
      <Page i18n={i18n}>
        <Account />
      </Page>
    ),
    container,
  );
  await tick();
  const errors = err.mock.calls.map((c) => String(c[0]));
  err.mockRestore();
  expect(container.getElementsByTagName("p")[0]).toBe(p);
  const pending = container.textContent;
  await l.answer("fr:account", { title: "Compte" });
  await l.answer("fr:default");
  await tick();

  expect(html).toContain("unavailable");
  expect([errors, pending, container.textContent]).toEqual([[], "loading", "Compte"]);
  dispose();
});
