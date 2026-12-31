/**
 * A piped stream, as a Node server writes one: what it flushes and when, and what a render
 * leaves behind on its instance.
 */
import { hydrate } from "@solidjs/web";
import { beforeAll, describe, expect, it } from "vitest";
import { createI18n, handover } from "../../src";
import { collect, make, manualLoader, markup, received, tick } from "../helpers";
import { Provide, Split } from "./app";

let server: typeof import("./render.server");
beforeAll(async () => {
  server = await import("./render.server");
}, 30_000);

const request = (locale = "en") => {
  const l = manualLoader();
  const { i18n } = make({ locale, timeZone: "UTC", messages: { [locale]: {} }, loader: l.load });
  return { l, i18n };
};
const json = <V,>(v: V): V => JSON.parse(JSON.stringify(v));

describe("a piped stream", () => {
  it.each([
    ["the boundary above the provider", "below", "<main><p>Store</p></main>"],
    ["the provider above the boundary", "above", "<p>Store</p>"],
    ["no boundary", "shop", "<p>Store</p>"],
  ])("%s: flushes nothing until the catalog is in, then the text", async (_, view, html) => {
    const { l, i18n } = request();
    const { chunks, done } = server.piped(i18n, view);
    await tick();
    await tick();
    expect([l.requested, chunks]).toEqual([["en:shop"], []]);
    await l.answer("en:shop", { title: "Store" });
    await done;
    expect(markup(chunks.join(""))).toBe(html);
    expect(handover(i18n).catalogs.shop).toEqual({ en: { title: "Store" } });
  });

  it("two siblings ask for their namespaces at once", async () => {
    const { l, i18n } = request();
    const { chunks, done } = server.piped(i18n, "pair");
    await tick();
    expect(l.requested).toEqual(["en:one", "en:two"]);
    await l.answer("en:two", { title: "Two" });
    await l.answer("en:one", { title: "One" });
    await done;
    expect(markup(chunks.join(""))).toBe("<p>One</p><p>Two</p>");
  });

  it("a second render of the boundary that reads another namespace waits for that one", async () => {
    const { l, i18n } = request();
    const { chunks, done } = server.piped(i18n, "swap");
    await tick();
    await l.answer("en:shop", { title: "Store" });
    await tick();
    expect(l.requested).toEqual(["en:shop", "en:detail"]);
    expect(chunks.join("")).not.toContain("not ready");
    await l.answer("en:detail", { title: "Detail" });
    await done;
    expect(chunks.join("")).toContain("Detail");
    expect(chunks.join("")).not.toContain("not ready");
  });

  it("a <T> that holds nothing waits for the load a component before it started; the hydration agrees", async () => {
    const { l, i18n: s } = request();
    const { chunks, done } = server.piped(s, "split");
    await tick();
    await l.answer("en:shop", { title: "Store" });
    await done;
    expect(markup(chunks.join(""))).toBe("<main><p>Store</p>Store</main>");
    const i18n = createI18n(json(handover(s)));
    const { container, complaints } = received(chunks.join(""));
    const dispose = hydrate(
      () => (
        <Provide i18n={i18n}>
          <Split />
        </Provide>
      ),
      container,
    );
    await tick();
    expect([container.textContent, complaints]).toEqual(["StoreStore", []]);
    dispose();
  });

  it("a <T> before the boundary has the text when its namespace is held above both", async () => {
    const { l, i18n } = request();
    const { chunks, done } = server.piped(i18n, "held");
    await tick();
    await l.answer("en:shop", { title: "Store" });
    await done;
    expect(markup(chunks.join(""))).toBe("<main>Store<p>Store</p></main>");
  });

  it("has() alone waits too", async () => {
    const { l, i18n } = request();
    const { chunks, done } = server.piped(i18n, "has");
    await tick();
    await l.answer("en:shop", { title: "Store" });
    await done;
    expect(markup(chunks.join(""))).toBe("<p>has it</p>");
  });

  it("a load nobody holds, aborted by a switch, ends the wait of a <T> that reads it", async () => {
    const { l, i18n } = request();
    void i18n.load("shop");
    const { chunks, done } = server.piped(i18n, "passive");
    await tick();
    void i18n.setLocale("de");
    await l.answer("de:default");
    await done;
    expect([i18n.locale, markup(chunks.join(""))]).toEqual(["de", "title"]);
  });

  it("a read between the landing and the change of locale waits for the change", async () => {
    const { l, i18n } = request();
    const first = server.piped(i18n, "shop");
    await tick();
    void i18n.setLocale("de");
    await l.answer("de:default");
    let late: ReturnType<typeof server.piped> | undefined;
    i18n.on(() => {
      // de:shop is in and the locale is still en: a state with no load in flight.
      if (!late && i18n.locale === "en" && i18n.has("title", { ns: "shop", locale: "de" }))
        late = server.piped(i18n, "passive");
    });
    await l.answer("de:shop", { title: "Laden" });
    await Promise.all([first.done, late!.done]);
    expect(markup(late!.chunks.join(""))).toBe("Laden");
  });

  it("two overlapping requests in different locales keep their own text and handover", async () => {
    const [en, de] = [request("en"), request("de")];
    const a = server.piped(en.i18n, "above");
    const b = server.piped(de.i18n, "above");
    await tick();
    await de.l.answer("de:shop", { title: "Laden" });
    await b.done;
    expect(a.chunks).toEqual([]);
    await en.l.answer("en:shop", { title: "Store" });
    await a.done;
    expect([a, b].map((r) => markup(r.chunks.join("")))).toEqual(["<p>Store</p>", "<p>Laden</p>"]);
    expect([en, de].map((r) => handover(r.i18n).catalogs.shop)).toEqual([
      { en: { title: "Store" } },
      { de: { title: "Laden" } },
    ]);
  });
});

describe("after a render", () => {
  it("its namespaces are not held: a switch loads the configured one only", async () => {
    const { l, i18n } = request();
    const { done } = server.piped(i18n, "pair");
    await tick();
    await l.answer("en:one");
    await l.answer("en:two");
    await done;
    l.requested.length = 0;
    void i18n.setLocale("de");
    expect(l.requested).toEqual(["de:default"]);
    i18n.destroy();
  });

  it("an aborted one holds nothing either", async () => {
    const { l, i18n } = request();
    const { abort } = server.piped(i18n, "above");
    await tick();
    abort();
    l.requested.length = 0;
    void i18n.setLocale("de");
    expect(l.requested).toEqual(["de:default"]);
    i18n.destroy();
  });

  it("the cached bound <T> keeps nothing of the request that made it", async () => {
    const render = (view: string) => {
      const i18n = createI18n({
        locale: "en",
        messages: { en: { hi: "x" } },
        catalogs: { leak: { en: { title: "L" } } },
      });
      const html = server.sync(i18n, view);
      i18n.destroy();
      return { html: markup(html), ref: new WeakRef(i18n) };
    };
    const first = render("leak");
    expect(first.html).toBe("<p>L</p>");
    // Solid itself keeps the last render's context until the next one.
    render("node");
    await collect();
    expect(first.ref.deref()).toBeUndefined();
  });
});
