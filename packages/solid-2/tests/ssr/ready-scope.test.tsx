/**
 * Check 9 of the ready/loading scope (owner brief 2026-11-10) on a real server render: a server
 * render of `useI18n()` waits for the configured namespaces under a Loading boundary (its flags
 * are rendered from them), and the browser, started from `handover()`, hydrates the same branch
 * with no mismatch and no request.
 */
import { hydrate } from "@solidjs/web";
import { beforeAll, expect, it } from "vitest";
import { createI18n, handover } from "../../src";
import { make, manualLoader, received, tick } from "../helpers";
import { Global, Page } from "./app";

let server: typeof import("./render.server");
beforeAll(async () => {
  server = await import("./render.server");
}, 30_000);
/** The page's own markup: no hydration keys, no hydration scripts. */
const markup = (html?: string) =>
  html?.replace(/ _hk=\w+/g, "").replace(/<script>.*<\/script>/s, "");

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
  expect([markup(html), l.requested.includes("en:help")]).toEqual(["<p>Store</p>", true]);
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
  expect(markup(html)).toBe("<p>title</p>");
});

it("a server render's wait that i18n.ready ends leaves no listener on the instance", async () => {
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
  // A switch aborts en:shop, the flight the wait's i18n.ready covered; de:shop still loads.
  void i18n.setLocale("de");
  await page;
  expect([live.size, l.requested.includes("de:shop")]).toEqual([0, true]);
  i18n.destroy();
});
