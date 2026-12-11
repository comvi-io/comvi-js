// @vitest-environment happy-dom
/**
 * @comvi/core/plugins — detect() and persist(), the 0.7 @comvi/plugin-locale-detector
 * behaviour over the one negotiate(): sources in order, the supported entry as spelled,
 * a persisted choice written on every switch, nothing outside a browser.
 * Ported by meaning from plugin-locale-detector: detection-defaults, cookie-source,
 * locale-detector (order, caches), unsupported-locale-persistence.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createI18n } from "../../src/instance";
import { detect, LOCALE_KEY, persist, type DetectOptions } from "../../src/plugins";
import { flush, manualLoader } from "../instance/helpers";

const clearCookies = () => {
  for (const c of document.cookie.split(";")) {
    const name = c.split("=")[0].trim();
    if (name) document.cookie = `${name}=; max-age=0; path=/`;
  }
};

beforeEach(() => {
  clearCookies();
  localStorage.clear();
  history.replaceState(null, "", "/");
});
afterEach(() => {
  clearCookies();
  localStorage.clear();
  history.replaceState(null, "", "/");
});

const navigatorLanguages = (langs: string[]) =>
  vi.spyOn(navigator, "languages", "get").mockReturnValue(langs);

/** The locale an instance starts in with `detect(o)` as its plugin (and `locale: start`). */
const detected = (o: DetectOptions, start = "en") =>
  createI18n({ locale: start, plugins: [detect(o)] }).locale;

describe("detect() — a plugin (design §3.3)", () => {
  const locales = ["en", "de", "pt-BR", "uk"];

  it("reads ?lang= first, then the cookie, then localStorage, then navigator.languages", () => {
    navigatorLanguages(["uk-UA"]);
    localStorage.setItem(LOCALE_KEY, "de");
    document.cookie = `${LOCALE_KEY}=pt-BR; path=/`;
    history.replaceState(null, "", "/?lang=en");
    expect(detected({ locales }, "uk")).toBe("en");
    history.replaceState(null, "", "/");
    expect(detected({ locales })).toBe("pt-BR");
    clearCookies();
    expect(detected({ locales })).toBe("de");
    localStorage.clear();
    expect(detected({ locales })).toBe("uk");
  });

  it("negotiates: a regional or differently spelled request maps to the supported entry as spelled", () => {
    navigatorLanguages(["pt_br", "en-GB"]);
    expect(detected({ locales })).toBe("pt-BR");
    navigatorLanguages(["de-CH"]);
    expect(detected({ locales })).toBe("de");
  });

  it("skips a source that names nothing supported; none match → the `locale` option stays", () => {
    navigatorLanguages(["ja"]);
    document.cookie = `${LOCALE_KEY}=fr; path=/`;
    expect(detected({ locales }, "uk")).toBe("uk");
    expect(detected({ locales })).toBe("en");
  });

  it("honours `order`, `queryParam` and `key`", () => {
    navigatorLanguages(["de"]);
    history.replaceState(null, "", "/?hl=uk");
    document.cookie = "my_locale=pt-BR; path=/";
    expect(detected({ locales, order: ["navigator", "query"] })).toBe("de");
    expect(detected({ locales, order: ["query"], queryParam: "hl" })).toBe("uk");
    expect(detected({ locales, order: ["cookie"], key: "my_locale" })).toBe("pt-BR");
  });

  it("survives a source that throws (blocked storage)", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });
    navigatorLanguages(["de"]);
    expect(detected({ locales })).toBe("de");
  });

  it("outside a browser does nothing", () => {
    navigatorLanguages(["de"]);
    vi.stubGlobal("document", undefined);
    try {
      expect(detected({ locales }, "uk")).toBe("uk");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("runs before the first loads: only the detected locale is requested", async () => {
    navigatorLanguages(["de"]);
    const loaded: string[] = [];
    const i18n = createI18n({
      locale: "en",
      plugins: [detect({ locales })],
      loader: async (l, n) => (loaded.push(`${l}:${n}`), { a: l }),
    });
    await i18n.ready;
    expect(i18n.locale).toBe("de");
    expect(i18n.t("a")).toBe("de");
    expect(loaded).toEqual(["de:default"]);
  });

  it("a detected locale that fails to load entirely leaves the `locale` option, loaded", async () => {
    navigatorLanguages(["de"]);
    const loaded: string[] = [];
    const i18n = createI18n({
      locale: "en",
      plugins: [detect({ locales })],
      onError: () => {},
      loader: async (l, n) => {
        loaded.push(`${l}:${n}`);
        if (l == "de") throw new Error("404");
        return { a: l };
      },
    });
    await vi.waitFor(() => expect(i18n.t("a")).toBe("en"));
    expect(i18n.locale).toBe("en");
    expect(loaded).toEqual(["de:default", "en:default"]);
  });
});

describe("detect() carries the built-in detector's mark (lot 0e item 6)", () => {
  const mark = Symbol.for("comvi");
  it("under Symbol.for('comvi'), kept through a spread that renames it; persist() has none", () => {
    const d = detect({ locales: ["en"] });
    expect((d as unknown as Record<symbol, unknown>)[mark]).toBe(1);
    expect(({ ...d, name: "x" } as unknown as Record<symbol, unknown>)[mark]).toBe(1);
    expect((persist() as unknown as Record<symbol, unknown>)[mark]).toBeUndefined();
  });
});

describe("detect() acts on the switch's outcome", () => {
  const locales = ["en", "de", "fr"];
  it("a detected locale overtaken by the app's setLocale() starts no recovery", async () => {
    navigatorLanguages(["de"]);
    const l = manualLoader();
    const i18n = createI18n({ locale: "en", plugins: [detect({ locales })], loader: l.load });
    expect(l.requested).toEqual(["de:default"]);
    void i18n.setLocale("fr");
    await flush();
    await l.answer("fr:default");
    expect(i18n.locale).toBe("fr");
    expect(l.requested).toEqual(["de:default", "fr:default"]);
  });

  it("a switch the app starts after the detected locale failed is not cancelled", async () => {
    navigatorLanguages(["de"]);
    const l = manualLoader();
    const i18n = createI18n({
      locale: "en",
      plugins: [detect({ locales })],
      loader: l.load,
      onError: () => {},
    });
    // The app waits for the first loads, then switches to its stored preference.
    void i18n.ready.then(() => i18n.setLocale("fr"));
    await l.fail("de:default");
    await l.answer("fr:default");
    await flush();
    expect(i18n.locale).toBe("fr");
    expect(l.requested).toEqual(["de:default", "en:default", "fr:default"]);
  });

  it("a failed detected locale starts no second request for a pair handed over as null", async () => {
    navigatorLanguages(["de"]);
    const l = manualLoader();
    createI18n({
      locale: "en",
      catalogs: { default: { en: null } },
      plugins: [detect({ locales })],
      loader: l.load,
      onError: () => {},
    });
    await l.fail("de:default");
    await flush();
    expect(l.requested).toEqual(["de:default"]);
  });

  it("a detected en-GB and its parent en both failing: en is asked once and stays failed", async () => {
    navigatorLanguages(["en-GB"]);
    const l = manualLoader();
    const errors: string[] = [];
    const i18n = createI18n({
      locale: "en",
      plugins: [detect({ locales: ["en", "en-GB"] })],
      loader: l.load,
      onError: (e) => void errors.push(`${e.code}:${e.locale}`),
    });
    await l.fail("en-GB:default");
    await l.fail("en:default");
    await flush();
    expect(l.requested).toEqual(["en-GB:default", "en:default"]);
    expect(i18n.locale).toBe("en");
    expect(errors.filter((e) => e == "load_failed:en")).toHaveLength(1);
  });
});

describe("persist()", () => {
  it("writes every locale switch to the cookie, and nothing at setup", async () => {
    const i18n = createI18n({ locale: "en", plugins: [persist()] });
    expect(document.cookie).not.toContain(LOCALE_KEY);
    await i18n.setLocale("de");
    expect(document.cookie).toContain(`${LOCALE_KEY}=de`);
    i18n.add("de", { a: "A" }); // a change that is not a switch
    await i18n.setLocale("pt-BR");
    expect(document.cookie).toContain(`${LOCALE_KEY}=pt-BR`);
  });

  it("writes to localStorage with to: 'storage', under its key", async () => {
    const i18n = createI18n({ locale: "en", plugins: [persist({ to: "storage", key: "k" })] });
    await i18n.setLocale("uk");
    expect(localStorage.getItem("k")).toBe("uk");
  });

  it("stops on destroy() and round-trips with detect()", async () => {
    const locales = ["en", "de"];
    const i18n = createI18n({ locale: "en", plugins: [detect({ locales }), persist()] });
    await i18n.setLocale("de");
    i18n.destroy();
    expect(detected({ locales })).toBe("de");
  });
});

describe("persist() writes the locale detect() switched to", () => {
  const locales = ["en", "de"];
  const stored = (to: "cookie" | "storage") =>
    to == "cookie"
      ? // A cleared cookie may linger as `comvi_locale=` (empty).
        document.cookie.match(new RegExp(`${LOCALE_KEY}=([^;]*)`))?.[1] || undefined
      : (localStorage.getItem(LOCALE_KEY) ?? undefined);
  const setups = {
    "inline catalogs": { messages: { en: { a: "A" }, de: { a: "Ä" } } },
    "a loader": { loader: async (l: string) => ({ a: l }) },
  };
  for (const to of ["cookie", "storage"] as const)
    for (const [source, opts] of Object.entries(setups))
      for (const first of ["detect", "persist"] as const)
        it(`${first}() first, ${source}, to the ${to}`, async () => {
          history.replaceState(null, "", "/?lang=de");
          const plugins = [detect({ locales }), persist({ to })];
          const i18n = createI18n({
            locale: "en",
            ...opts,
            plugins: first == "detect" ? plugins : plugins.reverse(),
          });
          await i18n.ready;
          await flush();
          expect(i18n.locale).toBe("de");
          expect(stored(to)).toBe("de");
          i18n.destroy();
        });

  it("nothing detected: no cookie and no storage entry", async () => {
    vi.spyOn(navigator, "languages", "get").mockReturnValue(["fr"]);
    for (const to of ["cookie", "storage"] as const) {
      const i18n = createI18n({
        locale: "en",
        messages: { en: { a: "A" } },
        plugins: [detect({ locales }), persist({ to })],
      });
      await flush();
      expect(i18n.locale).toBe("en");
      expect(stored(to)).toBeUndefined();
      i18n.destroy();
    }
  });
});

describe("option names that are not detect()'s are rejected", () => {
  it.each([
    ["supportedLocales", "locales"],
    ["lookupQuerystring", "queryParam"],
  ])("detect({ %s }) (its 0.7 name) throws in development, naming `%s`", (old, renamed) => {
    const o = {
      locales: ["en"],
      [old]: old == "lookupQuerystring" ? "hl" : ["en"],
    } as DetectOptions;
    expect(() => detect(o)).toThrow(
      new TypeError(`[@comvi/core/plugins] detect(): \`${old}\` is now \`${renamed}\``),
    );
  });

  it("detect({ supportedLocales }) alone, its 0.7 call, throws the rename, not a failure to iterate", () => {
    const o = { supportedLocales: ["en", "uk"] } as unknown as DetectOptions;
    expect(() => detect(o)).toThrow(
      new TypeError("[@comvi/core/plugins] detect(): `supportedLocales` is now `locales`"),
    );
  });

  it.each([
    ["supported", "locales"],
    ["query", "queryParam"],
  ])("detect({ %s }) throws in development, naming `%s` and no version", (old, renamed) => {
    const o = { locales: ["en"], [old]: old == "query" ? "hl" : ["en"] } as DetectOptions;
    expect(() => detect(o)).toThrow(
      new TypeError(
        `[@comvi/core/plugins] detect() has no option \`${old}\`: did you mean \`${renamed}\`?`,
      ),
    );
  });

  it("are type errors", () => {
    // Each call is complete but for the extra key: the error is that key alone.
    // @ts-expect-error `supportedLocales` is not an option
    expect(() => detect({ locales: ["en"], supportedLocales: ["en"] })).toThrow(TypeError);
    // @ts-expect-error `lookupQuerystring` is not an option
    expect(() => detect({ locales: ["en"], lookupQuerystring: "hl" })).toThrow(TypeError);
    // @ts-expect-error `supported` is not an option
    expect(() => detect({ locales: ["en"], supported: ["en"] })).toThrow(TypeError);
    // @ts-expect-error `query` is not an option
    expect(() => detect({ locales: ["en"], query: "hl" })).toThrow(TypeError);
  });

  it("are not keys of DetectOptions", () => {
    const none: [
      Extract<
        keyof DetectOptions,
        "supportedLocales" | "lookupQuerystring" | "supported" | "query"
      >,
    ] extends [never]
      ? true
      : false = true;
    expect(none).toBe(true);
  });

  it("an undefined value under one of them (a spread) is no error", () => {
    const rest = {
      supportedLocales: undefined,
      lookupQuerystring: undefined,
      supported: undefined,
      query: undefined,
    };
    expect(detect({ locales: ["en"], ...rest }).name).toBe("detect");
  });
});

describe("detect() without `locales`", () => {
  it.each([
    ["{}", {}],
    ["no options", undefined],
    ["a list that is not an array", { locales: "en" }],
  ])("throws a TypeError that names the option (%s)", (_, o) => {
    expect(() => detect(o as unknown as DetectOptions)).toThrow(
      new TypeError("[@comvi/core/plugins] detect(): `locales` is required, an array of locales"),
    );
  });
});

describe("detect({ order }) with a source that is not one of the four", () => {
  it("throws in development, naming the entry and the sources", () => {
    const order = ["bogus", "query"] as unknown as DetectOptions["order"];
    expect(() => detect({ locales: ["en"], order })).toThrow(
      new TypeError(
        "[@comvi/core/plugins] detect(): `order` has no source `bogus`; the sources are query, cookie, storage, navigator",
      ),
    );
  });

  it("is a type error", () => {
    // @ts-expect-error `bogus` is not a DetectSource
    expect(() => detect({ locales: ["en"], order: ["bogus"] })).toThrow(TypeError);
  });

  it("the four known sources, in any order and subset, are no error", () => {
    const order = ["navigator", "storage", "cookie", "query"] as const;
    expect(detect({ locales: ["en"], order }).name).toBe("detect");
    expect(detect({ locales: ["en"], order: [] }).name).toBe("detect");
  });
});

describe("plugin names", () => {
  it("are detect and persist", () => {
    expect([detect({ locales: [] }).name, persist().name]).toEqual(["detect", "persist"]);
  });
});

describe("detect() sources in detail", () => {
  const locales = ["en", "de", "uk"];

  it("reads its own cookie, not the first one", () => {
    document.cookie = "other=uk; path=/";
    document.cookie = `${LOCALE_KEY}=de; path=/`;
    expect(detected({ locales, order: ["cookie"] })).toBe("de");
  });

  it("reads the cookie of its exact name, not one whose name starts with it", () => {
    document.cookie = `${LOCALE_KEY}_old=uk; path=/`;
    document.cookie = `${LOCALE_KEY}=de; path=/`;
    expect(detected({ locales, order: ["cookie"] })).toBe("de");
  });

  it("falls back to navigator.language when navigator.languages is empty", () => {
    navigatorLanguages([]);
    vi.spyOn(navigator, "language", "get").mockReturnValue("de-DE");
    expect(detected({ locales, order: ["navigator"] })).toBe("de");
  });

  it("a source whose global throws reads nothing", () => {
    localStorage.setItem(LOCALE_KEY, "de");
    const get = vi.spyOn(window, "localStorage", "get").mockImplementationOnce(() => {
      throw new Error("SecurityError");
    });
    expect(detected({ locales, order: ["storage"] }, "uk")).toBe("uk");
    expect(get).toHaveBeenCalledTimes(1);
  });

  it("a detected locale equal to the start locale switches nothing (one load, even when it fails)", async () => {
    navigatorLanguages(["en"]);
    const loaded: string[] = [];
    const i18n = createI18n({
      locale: "en",
      plugins: [detect({ locales })],
      onError: () => {},
      loader: async (l, n) => {
        loaded.push(`${l}:${n}`);
        throw new Error("404");
      },
    });
    await i18n.ready;
    await vi.waitFor(() => expect(loaded).toEqual(["en:default"]));
    await new Promise((r) => setTimeout(r, 0));
    expect(loaded).toEqual(["en:default"]);
  });
});

describe("persist() writes", () => {
  const writes = () => {
    const set = vi.spyOn(document, "cookie", "set");
    return () => set.mock.calls.map((c) => c[0]);
  };

  it("exactly one cookie line per switch, path / and a year, no Secure on http", async () => {
    const i18n = createI18n({ locale: "en", plugins: [persist()] });
    const w = writes();
    await i18n.setLocale("de");
    i18n.add("de", { a: "A" });
    expect(w()).toEqual([`${LOCALE_KEY}=de; path=/; max-age=31536000; SameSite=Lax`]);
  });

  it("the domain when given, and Secure on https", async () => {
    vi.stubGlobal("location", { ...location, protocol: "https:" });
    try {
      const i18n = createI18n({ locale: "en", plugins: [persist({ domain: "example.com" })] });
      const w = writes();
      await i18n.setLocale("de");
      expect(w()).toEqual([
        `${LOCALE_KEY}=de; path=/; max-age=31536000; SameSite=Lax; domain=example.com; Secure`,
      ]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("nothing outside a browser, not even to storage", async () => {
    const i18n = createI18n({ locale: "en", plugins: [persist({ to: "storage" })] });
    vi.stubGlobal("document", undefined);
    try {
      await i18n.setLocale("de");
    } finally {
      vi.unstubAllGlobals();
    }
    expect(localStorage.getItem(LOCALE_KEY)).toBeNull();
  });
});
