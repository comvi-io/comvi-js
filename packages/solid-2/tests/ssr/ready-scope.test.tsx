/**
 * Check 9 of the ready/loading scope (owner brief 2026-11-10) on a real server render: a server
 * render of `useI18n()` waits for the configured namespaces under a Loading boundary (its flags
 * are rendered from them), and the browser, started from `handover()`, hydrates the same branch
 * with no mismatch and no request.
 */
import { hydrate } from "@solidjs/web";
import { beforeAll, expect, it } from "vitest";
import { createI18n, handover } from "../../src";
import { make, manualLoader, markup, received, tick } from "../helpers";
import { Account, Global, Page } from "./app";

let server: typeof import("./render.server");
beforeAll(async () => {
  server = await import("./render.server");
}, 30_000);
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
  const { container, complaints } = received(html);
  const dispose = hydrate(
    () => (
      <Page i18n={i18n}>
        <Global />
      </Page>
    ),
    container,
  );
  await tick();
  expect([container.textContent, complaints, l.requested]).toEqual(["Hi", [], []]);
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
  expect([html && markup(html), l.requested.includes("en:help")]).toEqual(["<p>Store</p>", true]);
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
  expect(html && markup(html)).toBe("<p>title</p>");
});

it("the flags of a render whose instance is destroyed are at rest", async () => {
  const l = manualLoader();
  const { i18n } = make({ locale: "en", timeZone: "UTC", messages: { en: {} }, loader: l.load });
  const page = server.page(i18n, "account");
  await tick();
  i18n.destroy();
  expect(markup(await page)).toBe("<p>unavailable</p>");
});

it("a render waiting on a load that a switch replaces follows the new one, and leaves no listener", async () => {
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
    const off = on(f);
    live.add(off);
    return () => (live.delete(off), off());
  };
  const page = server.page(i18n, "shop");
  await tick();
  // The switch aborts en:shop; the page waits for de:shop and never asks for en:shop again.
  void i18n.setLocale("de");
  await tick();
  expect(l.requested).toEqual(["en:shop", "de:shop"]);
  await l.answer("de:shop", { title: "Laden" });
  expect([markup(await page), live.size]).toEqual(["<p>Laden</p>", 0]);
  expect(handover(i18n).catalogs.shop).toEqual({ de: { title: "Laden" } });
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
  const { container, complaints } = received(html);
  const dispose = hydrate(
    () => (
      <Page i18n={i18n}>
        <Account />
      </Page>
    ),
    container,
  );
  await tick();
  const pending = container.textContent;
  await l.answer("fr:account", { title: "Compte" });
  await l.answer("fr:default");
  await tick();

  expect(html).toContain("unavailable");
  expect([complaints, pending, container.textContent]).toEqual([[], "loading", "Compte"]);
  dispose();
});
