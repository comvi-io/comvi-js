/**
 * useI18n(ns?) (design §3.5, §2.5). Ported by meaning from 0.7 vue-composable.test.ts,
 * reactive-state.test.ts and use-chain.test.ts: reactive state from the app's instance, a
 * namespace-bound t(), t() re-translating on a locale change, rtl direction, setLocale
 * proxied. Gone with the 0.7 surface: tRaw, hasTranslation, loadedLocales,
 * activeNamespaces, isInitializing, the formatters (→ @comvi/vue/format), useI18nLoader
 * (`i18n.load(ns)`), the capability composables.
 */
import { defineComponent, h, nextTick, ref, shallowRef, watchEffect } from "vue";
import { mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";
import { createI18n, useI18n, type UseI18n } from "../src";
import { make, manualLoader, mountWith, probe, settle } from "./helpers";

const capture = (i18n: ReturnType<typeof createI18n>, ns?: string) => {
  let got!: UseI18n<string>;
  const C = defineComponent({
    setup() {
      got = useI18n(ns);
      return () => null;
    },
  });
  const wrapper = mountWith(i18n, C);
  return { wrapper, get: () => got };
};

describe("useI18n()", () => {
  it("returns t, T, locale, dir, isLoading, isFetching, isFallback, setLocale and the instance", () => {
    const i18n = createI18n({ locale: "en", messages: { en: { hi: "Hi {name}" } } });
    const u = capture(i18n).get();
    expect(Object.keys(u).sort()).toEqual(
      [
        "T",
        "dir",
        "has",
        "i18n",
        "isFallback",
        "isFetching",
        "isLoading",
        "isReady",
        "locale",
        "setLocale",
        "t",
      ].sort(),
    );
    expect(u.t("hi", { name: "Ann" })).toBe("Hi Ann");
    expect(u.locale.value).toBe("en");
    expect(u.dir.value).toBe("ltr");
    expect(u.isFetching.value).toBe(false);
    expect(u.i18n).toBe(i18n);
    expect(u.setLocale).toBe(i18n.setLocale);
  });

  it("re-translates a template on a locale change", async () => {
    const i18n = createI18n({ locale: "en", messages: { en: { hi: "Hi" }, de: { hi: "Hallo" } } });
    const C = defineComponent({
      setup() {
        const { t } = useI18n();
        return () => h("p", t("hi"));
      },
    });
    const w = mountWith(i18n, C);
    expect(w.text()).toBe("Hi");
    await i18n.setLocale("de");
    await nextTick();
    expect(w.text()).toBe("Hallo");
  });

  it("locale is writable: setting it switches, and it keeps the old value until the catalogs are in", async () => {
    const l = manualLoader({ "de:default": { hi: "Hallo" } });
    const { i18n } = make({ locale: "en", messages: { en: { hi: "Hi" } }, loader: l.load });
    const u = capture(i18n).get();
    u.locale.value = "de";
    expect(l.requested).toEqual(["de:default"]);
    expect(u.locale.value).toBe("en");
    expect(u.isFetching.value).toBe(true);
    await l.answer("de:default");
    expect(u.locale.value).toBe("de");
    expect(u.t("hi")).toBe("Hallo");
  });

  it("the locale ref and useI18n().setLocale call the instance's setLocale as it is at the call, so a replacement after createI18n is used", async () => {
    const i18n = createI18n({ locale: "en", messages: { en: { hi: "Hi" }, de: { hi: "Hallo" } } });
    const own = i18n.setLocale;
    const replaced = vi.fn((l: string) => own(l));
    i18n.setLocale = replaced;
    const u = capture(i18n).get();
    expect(u.setLocale).toBe(replaced);
    u.locale.value = "de";
    expect(replaced).toHaveBeenCalledWith("de");
    await settle();
    expect(u.t("hi")).toBe("Hallo");
  });

  it("a switch through the locale ref that fails keeps the old locale and rejects nothing", async () => {
    const l = manualLoader();
    const { i18n, errors } = make({ locale: "en", messages: { en: {} }, loader: l.load });
    const u = capture(i18n).get();
    u.locale.value = "de";
    await l.fail("de:default");
    expect(u.locale.value).toBe("en");
    expect(errors.map((e) => e.code)).toEqual(["load_failed"]);
    // An invalid locale is reported, never thrown at the v-model.
    u.locale.value = "not a locale!";
    await settle();
    expect(u.locale.value).toBe("en");
    expect(errors.map((e) => e.code)).toContain("invalid_locale");
  });

  it("a switch through the locale ref whose loader rejects with a revoked proxy rejects nothing and re-runs its readers", async () => {
    const l = manualLoader();
    const { i18n } = make({ locale: "en", messages: { en: {} }, loader: l.load });
    const u = capture(i18n).get();
    const runs: string[] = [];
    watchEffect(() => void runs.push(u.locale.value), { flush: "sync" });
    // `instanceof` of a revoked proxy throws: the core must wrap it, not reject.
    const r = Proxy.revocable(new Error("revoked"), {});
    r.revoke();
    const seen: unknown[] = [];
    const own = process.listeners("unhandledRejection");
    const on = (e: unknown) => void seen.push(e);
    process.removeAllListeners("unhandledRejection");
    process.on("unhandledRejection", on);
    try {
      u.locale.value = "de";
      await l.fail("de:default", r.proxy);
      await new Promise((y) => setTimeout(y, 0));
    } finally {
      process.off("unhandledRejection", on);
      for (const x of own) process.on("unhandledRejection", x);
    }
    expect(seen).toEqual([]);
    expect(runs).toEqual(["en", "en"]);
  });

  it("a failed switch through the locale ref re-runs its readers, which read the locale on screen", async () => {
    const l = manualLoader();
    const { i18n } = make({ locale: "en", messages: { en: {} }, loader: l.load });
    const u = capture(i18n).get();
    const runs: string[] = [];
    watchEffect(() => void runs.push(u.locale.value), { flush: "sync" });
    u.locale.value = "de";
    await l.fail("de:default");
    expect(runs).toEqual(["en", "en"]);
    u.locale.value = "!!";
    await settle();
    expect(runs).toEqual(["en", "en", "en"]);
  });

  it("a switch through the locale ref that a newer one overtakes re-runs no reader", async () => {
    const l = manualLoader();
    const { i18n } = make({ locale: "en", messages: { en: {} }, loader: l.load });
    const u = capture(i18n).get();
    const runs: string[] = [];
    watchEffect(() => void runs.push(u.locale.value), { flush: "sync" });
    u.locale.value = "de";
    u.locale.value = "fr";
    await settle();
    expect(runs).toEqual(["en"]);
    await l.answer("fr:default");
    expect(runs).toEqual(["en", "fr"]);
  });

  it("reports rtl for a right-to-left locale", () => {
    const i18n = createI18n({ locale: "ar-EG", messages: { "ar-EG": { hi: "مرحبا" } } });
    expect(capture(i18n).get().dir.value).toBe("rtl");
  });

  it("per-call { ns } and { locale } reach the core (R3-1)", () => {
    const i18n = createI18n({
      locale: "en",
      catalogs: {
        default: { en: { hi: "Hi" }, de: { hi: "Hallo" } },
        shop: { en: { hi: "Shop hi" } },
      },
    });
    const { t } = capture(i18n).get();
    expect(t("hi", { ns: "shop" })).toBe("Shop hi");
    expect(t("hi", { locale: "de" })).toBe("Hallo");
  });

  it("$t is the default namespace's t() in every template, re-rendering on a switch", async () => {
    const i18n = createI18n({
      locale: "en",
      messages: { en: { hi: "Hi {n}" }, de: { hi: "Hallo {n}" } },
    });
    const C = defineComponent({ template: `<p>{{ $t("hi", { n: 1 }) }}</p>` });
    const w = mountWith(i18n, C);
    expect(w.text()).toBe("Hi 1");
    await i18n.setLocale("de");
    await nextTick();
    expect(w.text()).toBe("Hallo 1");
  });

  it("throws a readable error outside an app that installed an instance (development)", () => {
    const C = defineComponent({
      setup() {
        useI18n();
        return () => null;
      },
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(() => mount(C)).toThrow("[@comvi/vue] no app.use(i18n) above this component");
    warn.mockRestore();
  });

  it("names the package the app installed: [@comvi/nuxt] in a Nuxt app (the reporter)", async () => {
    const { reporter } = await import("@comvi/core/internal");
    const C = defineComponent({
      setup() {
        useI18n();
        return () => null;
      },
    });
    vi.spyOn(console, "warn").mockImplementation(() => {});
    reporter("@comvi/nuxt", "@comvi/vue");
    try {
      expect(() => mount(C)).toThrow("[@comvi/nuxt] no app.use(i18n) above this component");
    } finally {
      reporter("@comvi/vue", "@comvi/vue");
    }
  });
});

describe("reactivity slices (§2.5): counted renders", () => {
  it("a component reading only the locale does not re-render while a namespace loads; one calling t() does", async () => {
    const l = manualLoader({ "en:shop": { k: "K" } });
    const { i18n } = make({ locale: "en", messages: { en: { hi: "Hi" } }, loader: l.load });
    let locale!: UseI18n["locale"];
    const L = probe(() => locale.value);
    const T = probe(() => tt("hi"));
    let tt!: UseI18n["t"];
    const Root = defineComponent({
      setup() {
        const u = useI18n();
        locale = u.locale;
        tt = u.t;
        return () => [h(L.C), h(T.C)];
      },
    });
    mountWith(i18n, Root);
    expect([L.counter.count, T.counter.count]).toEqual([1, 1]);
    // A namespace load publishes twice (in flight, landed): the t() reader re-renders, the
    // locale reader does not.
    const p = i18n.load("shop");
    await nextTick();
    await l.answer("en:shop");
    await p;
    await nextTick();
    expect(L.counter.count).toBe(1);
    // Mount, the in-flight publish, the landed one: an extra publish would show here.
    expect(T.counter.count).toBe(3);
  });

  it("1,000 components reading the locale re-render 0 times while a namespace loads, once each on a switch (counted)", async () => {
    const l = manualLoader({ "en:shop": { k: "K" }, "de:default": {}, "de:shop": {} });
    const { i18n } = make({ locale: "en", messages: { en: {} }, loader: l.load });
    let renders = 0;
    const Reader = defineComponent({
      setup() {
        const { locale } = useI18n();
        return () => (renders++, h("i", locale.value));
      },
    });
    const w = mountWith(
      i18n,
      defineComponent({
        render: () =>
          h(
            "div",
            Array.from({ length: 1000 }, () => h(Reader)),
          ),
      }),
    );
    expect(renders).toBe(1000);
    void i18n.load("shop");
    await nextTick();
    await l.answer("en:shop");
    expect(renders).toBe(1000);
    void i18n.setLocale("de");
    // `load("shop")` pinned nothing (lot 4c): the switch waits for `default` only.
    await l.answer("de:default");
    expect(renders).toBe(2000);
    expect(w.findAll("i").every((x) => x.text() === "de")).toBe(true);
  });

  it("a component reading dir re-renders on a locale change only when the direction changes", async () => {
    const i18n = createI18n({
      locale: "en",
      messages: { en: {}, de: {}, ar: {} },
    });
    let dir!: UseI18n["dir"];
    const D = probe(() => dir.value);
    const Root = defineComponent({
      setup() {
        dir = useI18n().dir;
        return () => h(D.C);
      },
    });
    mountWith(i18n, Root);
    await i18n.setLocale("de");
    await nextTick();
    expect(D.counter.count).toBe(1);
    await i18n.setLocale("ar");
    await nextTick();
    expect(D.counter.count).toBe(2);
  });
});

describe("useI18n(ns)", () => {
  it("binds t to the namespace", () => {
    const i18n = createI18n({ locale: "en", catalogs: { admin: { en: { title: "Dashboard" } } } });
    expect(capture(i18n, "admin").get().t("title")).toBe("Dashboard");
  });

  it("activates the namespace after mount, never during setup or render", async () => {
    const l = manualLoader({ "en:shop": { title: "Shop" } });
    const { i18n } = make({ locale: "en", messages: { en: {} }, loader: l.load });
    const requestedInSetup: string[][] = [];
    const requestedInRender: string[][] = [];
    const C = defineComponent({
      setup() {
        const { t, isFetching } = useI18n("shop");
        requestedInSetup.push([...l.requested]);
        return () => {
          requestedInRender.push([...l.requested]);
          return h("p", `${isFetching.value}:${t("title")}`);
        };
      },
    });
    const w = mountWith(i18n, C);
    expect(requestedInSetup).toEqual([[]]);
    expect(requestedInRender[0]).toEqual([]);
    expect(l.requested).toEqual(["en:shop"]);
    expect(w.text()).toBe("true:title");
    await l.answer("en:shop");
    expect(w.text()).toBe("false:Shop");
  });

  it("a namespace not active yet renders as loading before its activation: no missing_key (lot 1d)", async () => {
    const l = manualLoader({ "en:shop": { title: "Shop" }, "en:cart": { n: "Cart" } });
    const { i18n, errors } = make({
      locale: "en",
      // `cart` holds a catalog of ANOTHER locale only: activation still loads `en`.
      catalogs: { default: { en: {} }, cart: { de: { n: "Korb" } } },
      loader: l.load,
    });
    const C = defineComponent({
      setup() {
        const shop = useI18n("shop");
        const cart = useI18n("cart");
        return () =>
          h(
            "p",
            `${shop.isFetching.value}:${shop.t("title")}|${cart.isFetching.value}:${cart.t("n")}`,
          );
      },
    });
    const w = mountWith(i18n, C);
    expect(w.text()).toBe("true:title|true:n");
    expect(errors.filter((e) => e.code == "missing_key")).toEqual([]);
    await l.answer("en:shop");
    await l.answer("en:cart");
    expect(w.text()).toBe("false:Shop|false:Cart");
    expect(errors).toEqual([]);
  });

  it("without a loader: a namespace with no catalog is never stuck loading and no missing key (development warns); an absent key of a catalog in place is reported at once", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { i18n, errors } = make({ locale: "en", messages: { en: {} } });
    const u = capture(i18n, "shop").get();
    expect(u.isFetching.value).toBe(false);
    expect(u.t("title")).toBe("title");
    expect(errors).toEqual([]);
    expect(i18n.t("nope")).toBe("nope");
    expect(errors.map((e) => [e.code, e.ns])).toEqual([["missing_key", "default"]]);
    await new Promise((y) => setTimeout(y));
    expect(warn.mock.calls.map((c) => String(c[0]).includes("no loader is configured"))).toEqual([
      true,
    ]);
  });

  it("isFetching is per namespace and covers a switch in flight", async () => {
    const l = manualLoader({ "de:default": { hi: "Hallo" }, "de:shop": {} });
    const { i18n } = make({
      locale: "en",
      catalogs: { default: { en: { hi: "Hi" } }, shop: { en: {} } },
      namespaces: ["default", "shop"],
      loader: l.load,
    });
    let a!: UseI18n["isFetching"];
    let b!: UseI18n["isFetching"];
    const C = defineComponent({
      setup() {
        a = useI18n("default").isFetching;
        b = useI18n("shop").isFetching;
        return () => h("p", `${a.value}/${b.value}`);
      },
    });
    const w = mountWith(i18n, C);
    expect(w.text()).toBe("false/false");
    const p = i18n.setLocale("de");
    await nextTick();
    expect(w.text()).toBe("true/true");
    await l.answer("de:default");
    expect(w.text()).toBe("false/true");
    await l.answer("de:shop");
    await p;
    await nextTick();
    expect(w.text()).toBe("false/false");
  });

  it("a remount after a failed load does not fetch it again; i18n.load(ns) retries", async () => {
    const l = manualLoader({ "en:shop": { title: "Shop" } });
    const { i18n } = make({ locale: "en", messages: { en: {} }, loader: l.load });
    const Shop = defineComponent({
      setup() {
        const { t } = useI18n("shop");
        return () => h("p", t("title"));
      },
    });
    const k = ref(0);
    const List = defineComponent({ setup: () => () => h(Shop, { key: k.value }) });
    const w = mountWith(i18n, List);
    await l.fail("en:shop");
    k.value++;
    await settle();
    k.value++;
    await settle();
    expect(l.requested).toEqual(["en:shop"]);
    void i18n.load("shop");
    await l.answer("en:shop");
    expect(l.requested).toEqual(["en:shop", "en:shop"]);
    expect(w.text()).toBe("Shop");
  });

  it("tag handlers shared by the app (one object passed to t()) get their children as ONE child", async () => {
    const seen: unknown[] = [];
    const b = (c: unknown) => (seen.push(c), h("b", c as string));
    const { i18n, errors } = make({
      locale: "en",
      messages: { en: { a: "<x>one <y>two</y></x>" } },
    });
    const handlers = shallowRef<Record<string, (c: unknown) => unknown>>({ x: b, y: b });
    const C = defineComponent({
      setup() {
        const { t } = useI18n();
        return () => h("div", null, [t("a", handlers.value)]);
      },
    });
    const w = mountWith(i18n, C);
    expect(w.html()).toBe("<div><b>one <b>two</b></b></div>");
    // `y` gets the text "two"; `x` gets ONE child: the list of "one " and `y`'s node.
    expect(seen[0]).toBe("two");
    expect((seen[1] as unknown[]).length).toBe(2);
    handlers.value = { x: (c: unknown) => h("i", c as string), y: b };
    await nextTick();
    expect(w.html()).toBe("<div><i>one <b>two</b></i></div>");
    expect(errors).toEqual([]);
  });

  it("returns a bound <T> per namespace: one component for every caller, the namespace fixed", async () => {
    const i18n = createI18n({
      locale: "en",
      catalogs: { default: { en: { k: "D" } }, shop: { en: { k: "Shop {n}" } } },
    });
    const Ts = new Set<unknown>();
    const n = ref(0);
    const C = defineComponent({
      setup() {
        const { T } = useI18n("shop");
        Ts.add(T);
        Ts.add(useI18n("shop").T);
        return () => h(T as never, { i18nKey: "k", n: n.value });
      },
    });
    const w = mountWith(i18n, C);
    mountWith(i18n, C);
    expect(w.text()).toBe("Shop 0");
    n.value++;
    await nextTick();
    expect(w.text()).toBe("Shop 1");
    i18n.add("en", { k: "Shop {n}!" }, "shop");
    await nextTick();
    expect(w.text()).toBe("Shop 1!");
    expect(Ts.size).toBe(1);
  });

  it("the bound <T> takes the key as a template spells it: i18n-key", () => {
    const i18n = createI18n({ locale: "en", catalogs: { shop: { en: { k: "Shop {n}" } } } });
    const C = defineComponent({
      setup() {
        const { T } = useI18n("shop");
        return () => h(T as never, { "i18n-key": "k", n: 2 });
      },
    });
    expect(mountWith(i18n, C).text()).toBe("Shop 2");
  });

  it("binds <T> to a namespace named like an Object.prototype member", () => {
    const i18n = createI18n({
      locale: "en",
      catalogs: { constructor: { en: { k: "C" } }, toString: { en: { k: "S" } } },
    });
    const C = defineComponent({
      setup() {
        const A = useI18n("constructor").T;
        const B = useI18n("toString").T;
        return () => [h(A as never, { i18nKey: "k" }), h(B as never, { i18nKey: "k" })];
      },
    });
    expect(mountWith(i18n, C).text()).toBe("CS");
  });
});

describe("useI18n(ns).has", () => {
  const catalogs = {
    account: { de: { greeting: "Willkommen" }, en: { greeting: "Welcome", bye: "Bye" } },
  };

  it.each([
    ["greeting", undefined, true, "Willkommen"],
    ["nope", undefined, false, "nope"],
    ["bye", undefined, true, "Bye"],
    ["bye", false, false, "Bye"],
  ] as const)("has(%s, fallback %s) → %s, t → %s", (key, fallback, has, text) => {
    const { i18n } = make({ locale: "de", fallbackLocale: "en", catalogs });
    const u = capture(i18n, "account").get();

    const got = [u.has(key, fallback === undefined ? undefined : { fallback }), u.t(key)];

    expect(got).toEqual([has, text]);
  });

  it("one result across switches → has and t agree while a switch is pending and after a later one wins", async () => {
    const l = manualLoader();
    const { i18n } = make({
      locale: "en",
      loader: l.load,
      catalogs: { account: { en: { a: "A-en" } } },
    });
    const u = capture(i18n, "account").get();
    void i18n.setLocale("de");
    await settle();
    const pending = [u.has("a"), u.t("a"), u.has("b")];
    void i18n.setLocale("fr");
    for (const k of [...new Set(l.requested)].filter((k) => k.startsWith("fr:")))
      await l.answer(k, k === "fr:account" ? { b: "B-fr" } : {});

    await settle();

    expect([pending, [u.has("a"), u.t("a"), u.has("b"), u.t("b")]]).toEqual([
      [true, "A-en", false],
      [false, "a", true, "B-fr"],
    ]);
  });
});
