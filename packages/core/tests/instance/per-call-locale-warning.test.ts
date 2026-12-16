/**
 * `t(key, { locale })` reads only catalogs already in place. A development build warns once per
 * (instance, locale, namespace) when the call's locale has no catalog and nothing loads it.
 */
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { core } from "../../src/instance";
import { acquire, view, state, translate } from "../../src/internal";
import { reporter } from "../../src/errors";
import { flush, make, manualLoader } from "./helpers";

let warn: MockInstance;
beforeEach(() => {
  warn = vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => warn.mockRestore());

const lines = () => warn.mock.calls.map((c) => c[0] as string);

describe("development per-call locale warning (COMVI-127)", () => {
  it("per-call locale with no catalog and nobody loading it → one warning for repeated calls", () => {
    const { load } = manualLoader();
    const { i18n, errors } = make({
      locale: "en",
      messages: { en: { title: "T" } },
      loader: load,
    });

    const out = [
      i18n.t("title", { locale: "de" }),
      i18n.t("title", { locale: "de" }),
      i18n.t("other", { locale: "de" }),
    ];

    expect(out).toEqual(["title", "title", "other"]);
    expect(lines()).toEqual([
      expect.stringContaining('with the locale "de" (namespace "default")'),
    ]);
    expect(load).not.toHaveBeenCalled();
    expect(errors).toEqual([]);
  });

  it("another locale warns separately", () => {
    const { i18n } = make({ locale: "en", messages: { en: { title: "T" } } });

    i18n.t("title", { locale: "de" });
    i18n.t("title", { locale: "fr" });

    expect(warn).toHaveBeenCalledTimes(2);
  });

  it("the catalog is in place (inline messages) → no warning", () => {
    const { i18n } = make({
      locale: "en",
      messages: { en: { title: "T" }, de: { title: "D" } },
    });

    expect(i18n.t("title", { locale: "de" })).toBe("D");
    expect(warn).not.toHaveBeenCalled();
  });

  it("the catalog is added with add() → no warning", () => {
    const { i18n } = make({ locale: "en", messages: { en: { title: "T" } } });
    i18n.add("de", { title: "D" });

    expect(i18n.t("title", { locale: "de" })).toBe("D");
    expect(warn).not.toHaveBeenCalled();
  });

  it("the locale is a fallback locale the loader is loading → no warning while it loads", () => {
    const { load } = manualLoader();
    const { i18n } = make({ locale: "en", fallbackLocale: "de", loader: load });

    i18n.t("title", { locale: "de" });

    expect(load).toHaveBeenCalledWith("de", "default", expect.anything());
    expect(warn).not.toHaveBeenCalled();
  });

  it("the call's locale is the instance's own locale → no warning", () => {
    const { i18n } = make({ locale: "en", messages: { en: { title: "T" } } });

    i18n.t("title", { locale: "en" });
    i18n.t("missing", { locale: "en" });

    expect(warn).not.toHaveBeenCalled();
  });
});

describe("each condition of the per-call locale warning stands alone (COMVI-127 review)", () => {
  const perCall = (i18n: ReturnType<typeof make>["i18n"], locale: string, ns?: string) =>
    i18n.t("title", { locale, ns });

  it("a namespace held only by add() and not active: the fallback chain of the locale on screen does not load it → warns", () => {
    const { load } = manualLoader();
    const { i18n } = make({
      locale: "en",
      fallbackLocale: ["de", "en"],
      messages: { en: { title: "T" } },
      loader: load,
    });
    i18n.add("en", { title: "S" }, "shop");

    expect(perCall(i18n, "de", "shop")).toBe("S");

    expect(lines()).toEqual([expect.stringContaining('(namespace "shop")')]);
  });

  it("a namespace the instance holds (namespaces option) loads the fallback locale → no warning", () => {
    const { load } = manualLoader();
    const { i18n } = make({
      locale: "en",
      fallbackLocale: ["de", "en"],
      namespaces: ["default", "shop"],
      loader: load,
    });

    perCall(i18n, "de", "shop");

    expect(warn).not.toHaveBeenCalled();
  });

  it("a switch to the locale is in flight → no warning", () => {
    const { load, pending } = manualLoader();
    const { i18n } = make({ locale: "en", messages: { en: { title: "T" } }, loader: load });

    void i18n.setLocale("de");
    perCall(i18n, "de");

    expect([...pending.keys()]).toEqual(["de:default"]);
    expect(warn).not.toHaveBeenCalled();
  });

  it("the requested locale's load failed (reported) → no warning", async () => {
    const { load, fail } = manualLoader();
    const { i18n, errors } = make({
      locale: "en",
      messages: { en: { title: "T" } },
      loader: load,
    });
    const switched = i18n.setLocale("de");
    await fail("de:default");
    await switched;

    perCall(i18n, "de");

    expect(errors.map((e) => e.code)).toContain("load_failed");
    expect(warn).not.toHaveBeenCalled();
  });

  it("only a parent has a catalog in place → no warning", () => {
    const { i18n } = make({ locale: "en", messages: { en: { title: "T" }, pt: { title: "P" } } });

    expect(perCall(i18n, "pt-BR")).toBe("P");

    expect(warn).not.toHaveBeenCalled();
  });

  it("a parent failed silently and the unrequested regional locale has nothing → warns", async () => {
    const { load, answer, fail } = manualLoader();
    const { i18n, errors } = make({ locale: "pt-BR", loader: load });
    await answer("pt-BR:default", { title: "BR" });
    await fail("pt:default");
    await flush();

    perCall(i18n, "pt-PT");

    expect(errors).toEqual([]);
    expect(lines()).toEqual([expect.stringContaining('with the locale "pt-PT"')]);
  });

  it("two namespaces of one locale warn once each", () => {
    const { i18n } = make({ locale: "en", messages: { en: { title: "T" } } });

    perCall(i18n, "de");
    perCall(i18n, "de", "shop");
    perCall(i18n, "de", "shop");

    expect(lines()).toEqual([
      expect.stringContaining('(namespace "default")'),
      expect.stringContaining('(namespace "shop")'),
    ]);
  });

  it("add() after the first read → the next read renders it and prints nothing new", () => {
    const { i18n } = make({ locale: "en", messages: { en: { title: "T" } } });
    perCall(i18n, "de");

    i18n.add("de", { title: "D" });

    expect(perCall(i18n, "de")).toBe("D");
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("a server handover marks the pair failed in a render-local view → no warning, and none from the idle check after the timers run", () => {
    vi.useFakeTimers();
    try {
      const { i18n } = make({ locale: "en", messages: { en: { title: "T" } } });
      const v = view(i18n, state(i18n), { default: { de: null } });

      translate(i18n, v, "title", { locale: "de" });
      vi.advanceTimersByTime(1000);

      expect(warn).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("de_AT and de-AT are one locale → one warning", () => {
    const { i18n } = make({ locale: "en", messages: { en: { title: "T" } } });

    perCall(i18n, "de_AT");
    perCall(i18n, "de-AT");

    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("a namespace named like the dedup key does not hide the warning", () => {
    const { i18n } = make({ locale: "en", messages: { en: { title: "T" } } });
    i18n.t("title", { ns: "\0\0de\0default" });

    perCall(i18n, "de");

    expect(lines().filter((l) => l.includes('with the locale "de"'))).toHaveLength(1);
  });

  it("no loader: one read prints one warning, the generic idle warning stays silent after the timers run", () => {
    vi.useFakeTimers();
    try {
      const { i18n } = make({ locale: "en", messages: { en: { title: "T" } } });

      perCall(i18n, "de");
      vi.advanceTimersByTime(1000);

      expect(warn).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("a namespace a render declared and no hold has followed yet, in a fallback locale of the locale on screen → no warning", () => {
    const { load } = manualLoader();
    const { i18n } = make({
      locale: "en",
      fallbackLocale: ["de", "en"],
      messages: { en: { title: "T" } },
      loader: load,
    });
    core(i18n).p!("shop");

    perCall(i18n, "de", "shop");

    expect(warn).not.toHaveBeenCalled();
  });

  it("a per-call locale equal to the one on screen is left to the generic idle warning, printed after the task", () => {
    vi.useFakeTimers();
    try {
      const { i18n } = make({ locale: "en", messages: { en: { title: "T" } } });

      perCall(i18n, "en", "shop");
      expect(warn).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1000);

      expect(lines()).toEqual([expect.stringContaining('reads namespace "shop"')]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("a declared namespace loads a parent of the call's locale (fallback pt, call pt-BR) → no warning", () => {
    const { load } = manualLoader();
    const { i18n } = make({
      locale: "en",
      fallbackLocale: "pt",
      messages: { en: { title: "T" } },
      loader: load,
    });
    core(i18n).p!("shop");

    perCall(i18n, "pt-BR", "shop");

    expect(warn).not.toHaveBeenCalled();
  });

  it("a declared namespace whose parent load failed does not count as loading it → warns", async () => {
    const { load, answer, fail } = manualLoader();
    const { i18n } = make({ locale: "en", fallbackLocale: "pt", loader: load });
    await answer("en:default", { title: "T" });
    await fail("pt:default");
    core(i18n).p!("default");

    perCall(i18n, "pt-BR");

    expect(lines()).toEqual([expect.stringContaining('with the locale "pt-BR"')]);
  });

  it("a handover carries the declared namespace's parent as failed → the parent does not count as loading it → warns", () => {
    const { load } = manualLoader();
    const { i18n } = make({
      locale: "en",
      fallbackLocale: "pt",
      messages: { en: { title: "T" } },
      loader: load,
    });
    core(i18n).p!("shop");
    const v = view(i18n, state(i18n), { shop: { pt: null } });

    translate(i18n, v, "title", { locale: "pt-BR" }, "shop");

    expect(lines()).toEqual([expect.stringContaining('with the locale "pt-BR"')]);
  });

  it("an idle namespace named like a declaration marker does not make the namespace look declared", () => {
    vi.useFakeTimers();
    try {
      const { load } = manualLoader();
      const { i18n } = make({
        locale: "en",
        fallbackLocale: ["de", "en"],
        messages: { en: { title: "T" } },
        loader: load,
      });
      i18n.t("title", { ns: "\0shop" });
      vi.advanceTimersByTime(1000);
      warn.mockClear();

      perCall(i18n, "de", "shop");

      expect(lines()).toEqual([expect.stringContaining('(namespace "shop")')]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("an active namespace whose flight the render's older state does not show yet → no warning", () => {
    const { load } = manualLoader();
    const { i18n } = make({
      locale: "en",
      fallbackLocale: ["de", "en"],
      messages: { en: { title: "T" } },
      loader: load,
    });
    const before = state(i18n);
    acquire(i18n, "shop");

    translate(i18n, before, "title", { locale: "de" }, "shop");

    expect(warn).not.toHaveBeenCalled();
  });

  it("no loader: a fallback locale of the locale on screen is not loaded by anything → warns", () => {
    const { i18n } = make({
      locale: "en",
      fallbackLocale: ["de", "en"],
      messages: { en: { title: "T" } },
    });

    perCall(i18n, "de");

    expect(lines()).toEqual([expect.stringContaining('with the locale "de"')]);
  });

  it("only a parent of the call's locale is in flight (an explicit load of an inactive namespace) → no warning", () => {
    const { load, pending } = manualLoader();
    const { i18n } = make({
      locale: "en",
      fallbackLocale: "pt",
      messages: { en: { title: "T" } },
      loader: load,
    });
    void i18n.load("shop");

    perCall(i18n, "pt-BR", "shop");

    expect([...pending.keys()]).toContain("pt:shop");
    expect(warn).not.toHaveBeenCalled();
  });

  it("no loader: repeated reads print one warning in all, after the timers run too", () => {
    vi.useFakeTimers();
    try {
      const { i18n } = make({ locale: "en", messages: { en: { title: "T" } } });

      perCall(i18n, "de");
      perCall(i18n, "de");
      perCall(i18n, "de");
      vi.advanceTimersByTime(1000);

      expect(warn).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("a namespace named like the real dedup key (de + NUL + default) does not hide the warning", () => {
    const { i18n } = make({ locale: "en", messages: { en: { title: "T" } } });
    i18n.t("title", { ns: "de\0default" });
    warn.mockClear();

    perCall(i18n, "de");

    expect(lines()).toEqual([expect.stringContaining('(namespace "default")')]);
  });

  it("a named namespace with a loader gets the fallbackLocale remedy and the catalogs remedy", () => {
    const { load } = manualLoader();
    const { i18n } = make({ locale: "en", messages: { en: { title: "T" } }, loader: load });

    perCall(i18n, "de", "shop");

    const [line] = lines();
    expect(line).toContain('catalogs["shop"]["de"]');
    expect(line).toContain("fallbackLocale");
  });

  it("the remedy matches the case: default namespace names messages, a named one names catalogs and add() with its namespace, fallbackLocale only with a loader", () => {
    const noLoader = make({ locale: "en", messages: { en: { title: "T" } } }).i18n;
    const { load } = manualLoader();
    const withLoader = make({ locale: "en", messages: { en: { title: "T" } }, loader: load }).i18n;

    perCall(noLoader, "de");
    perCall(noLoader, "de", "shop");
    perCall(withLoader, "de");

    const [a, b, c] = lines();
    expect(a).toContain('`messages` option or call i18n.add("de", catalog)');
    expect(a).not.toContain("fallbackLocale");
    expect(b).toContain('catalogs["shop"]["de"]');
    expect(b).toContain('i18n.add("de", catalog, "shop")');
    expect(c).toContain("fallbackLocale");
  });

  it.each([
    ["@comvi/nuxt", 'Put the catalog in `comvi.messages` or call i18n.add("de", catalog)'],
    ["@comvi/next", 'Call i18n.add("de", catalog)'],
  ])("under %s the remedy names only what the adapter offers", (name, first) => {
    reporter(name);
    try {
      const { load } = manualLoader();
      const { i18n } = make({ locale: "en", messages: { en: { title: "T" } }, loader: load });

      perCall(i18n, "de");
      perCall(i18n, "de", "shop");

      const [a, b] = lines();
      expect(a).toContain(`[${name}]`);
      expect(a).toContain(
        `loads: t() reads only catalogs already in place. ${first}, or name "de" in`,
      );
      expect(b).toContain('Call i18n.add("de", catalog, "shop"), or name "de" in');
      for (const line of [a, b]) expect(line).not.toContain("`catalogs` option");
    } finally {
      reporter("@comvi/core");
    }
  });
});
