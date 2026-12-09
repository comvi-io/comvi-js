// @vitest-environment node
/**
 * The server build's `useI18n()`, `useLocale()` and `<T>`: they read the locale and the instances
 * that the request's `getI18n()` recorded. React's `cache()` is replaced by a per-request memo the
 * test opens (as in getI18n.test.tsx); the real `cache()`, the RSC render order, the static build
 * and the hydration are proven by the Next apps of `scripts/test-apps-smoke`, not here.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { prerender } from "react-dom/static";
import { createElement, type ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const scope = vi.hoisted(() => ({ memo: new Map<unknown, Map<string, unknown>>() }));
vi.mock("react", async (orig) => {
  const react = await orig<typeof import("react")>();
  return {
    ...react,
    cache: <A extends unknown[], R>(fn: (...a: A) => R) => {
      return (...args: A): R => {
        let m = scope.memo.get(fn);
        if (!m) scope.memo.set(fn, (m = new Map()));
        const k = JSON.stringify(args);
        if (!m.has(k)) m.set(k, fn(...args));
        return m.get(k) as R;
      };
    },
  };
});
vi.mock("next/headers", () => ({ headers: async () => ({ get: () => null }) }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

const server = await import("../src/index.server");
const { createGetI18n, useI18n, useLocale, T } = server as unknown as {
  createGetI18n: typeof import("../src/index.server").createGetI18n;
  useI18n: (ns?: string) => {
    t: (k: string, p?: object) => unknown;
    T: (p: object) => unknown;
    locale: string;
    dir: string;
    isReady: boolean;
    isLoading: boolean;
    isFetching: boolean;
    isFallback: boolean;
    has: (k: string, o?: { ns?: string; fallback?: boolean }) => boolean;
    setLocale: (l: string) => unknown;
    i18n: unknown;
  };
  useLocale: () => string;
  T: (p: object) => unknown;
};

const CATALOGS: Record<string, Record<string, string>> = {
  "en:default": { hi: "Hello, {name}!", terms: "Read <link><b>the terms</b></link>." },
  "uk:default": { hi: "Привіт, {name}!", terms: "Прочитайте <link><b>умови</b></link>." },
  "en:admin": { title: "Admin" },
  "uk:admin": { title: "Адмін" },
  "en:shop": { title: "Shop" },
  "en:void": { m: "Line 1<br>x</br>Line 2" },
};
let asked: string[] = [];
const options = {
  locales: ["en", "uk"],
  defaultLocale: "en",
  fallbackLocale: "en",
  timeZone: "UTC",
  loader: async (locale: string, ns: string) => {
    asked.push(`${locale}:${ns}`);
    const c = CATALOGS[`${locale}:${ns}`];
    if (!c) throw new Error("404");
    return c;
  },
  onError: () => {},
};
const getI18n = createGetI18n(options);
const html = (n: unknown) => renderToStaticMarkup(createElement("p", null, n as ReactElement));

const NONE =
  'in a Server Component renders the locale bound by getI18n.bindServerHooks({ locale }), and nothing has bound one before this component: call `await getI18n.bindServerHooks({ locale })` in the page or layout that renders it (each page and layout renders on its own: a client navigation renders the page without its layout), or add "use client" at the top of this file. In a "use cache" function, bind in that function: it has a scope of its own';

beforeEach(() => {
  scope.memo = new Map();
  asked = [];
});

describe("before any getI18n() of the request", () => {
  it.each(["useI18n", "useLocale"] as const)("%s throws what to call", (name) => {
    expect(() => (name === "useI18n" ? useI18n() : useLocale())).toThrow(
      `[@comvi/next] \`${name}\` ${NONE}`,
    );
  });
  it("<T> throws the same, naming <T>", () => {
    expect(() => T({ i18nKey: "hi" })).toThrow(`[@comvi/next] \`<T>\` ${NONE}`);
  });
  it("a new request starts empty", async () => {
    await getI18n.bindServerHooks({ locale: "uk" });
    expect(useLocale()).toBe("uk");
    scope.memo = new Map();
    expect(() => useLocale()).toThrow(NONE);
  });
});

describe("after a binding", () => {
  it("useI18n(): t, locale, dir, i18n and the flags of a finished server render", async () => {
    const { i18n } = await getI18n.bindServerHooks({ locale: "uk" });
    const r = useI18n();
    expect(r.t("hi", { name: "Ada" })).toBe("Привіт, Ada!");
    expect([r.locale, r.dir, r.isReady, r.isLoading, r.isFetching]).toEqual([
      "uk",
      "ltr",
      true,
      false,
      false,
    ]);
    expect(r.i18n).toBe(i18n);
    expect(useLocale()).toBe("uk");
  });

  it.each([
    ["title", {}, true],
    ["nope", {}, false],
    ["hi", { ns: "default" }, true],
    ["title", { ns: "shop", fallback: false }, false],
    ["title", { ns: "shop" }, true],
  ] as const)('useI18n("admin").has(%s, %j) → %s', async (key, o, want) => {
    await getI18n.bindServerHooks({ locale: "uk", ns: ["default", "admin", "shop"] });

    const got = useI18n("admin").has(key, o);

    expect(got).toBe(want);
  });

  it("setLocale() throws: the locale is the URL's", async () => {
    await getI18n.bindServerHooks({ locale: "uk" });
    expect(() => useI18n().setLocale("en")).toThrow(
      "[@comvi/next] setLocale() in a Server Component: the locale is the URL's. Navigate to switch it (<Link locale>, useLocalizedRouter() in a Client Component)",
    );
  });

  it("<T>: a tag by a prop, by components, and the bound <T>", async () => {
    await getI18n.bindServerHooks({ locale: "uk" });
    expect(
      html(T({ i18nKey: "terms", link: (c: never) => createElement("a", { href: "/t" }, c) })),
    ).toBe('<p>Прочитайте <a href="/t">умови</a>.</p>');
    expect(
      html(
        T({
          i18nKey: "terms",
          components: { link: { component: "a", props: { href: "/x" } }, b: "strong" },
        }),
      ),
    ).toBe('<p>Прочитайте <a href="/x"><strong>умови</strong></a>.</p>');
    expect(html(useI18n().T({ i18nKey: "hi", name: "Ada" }))).toBe("<p>Привіт, Ada!</p>");
  });

  it("<T> with a void element name and content (components br: 'br') → <br>, then the content", async () => {
    await getI18n.bindServerHooks({ locale: "en", ns: "void" });

    const out = html(T({ i18nKey: "m", ns: "void", components: { br: "br" } }));

    expect(out).toBe("<p>Line 1<br/>xLine 2</p>");
  });

  it("a namespace the request loaded reads from its instance", async () => {
    await getI18n.bindServerHooks({ locale: "en", ns: "admin" });
    expect(useI18n("admin").t("title")).toBe("Admin");
    expect(html(T({ i18nKey: "title", ns: "admin" }))).toBe("<p>Admin</p>");
  });

  it("an instance with more namespaces serves each of them", async () => {
    await getI18n.bindServerHooks({ locale: "uk", ns: ["admin", "default"] });
    expect(useI18n().t("hi", { name: "A" })).toBe("Привіт, A!");
    expect(useI18n("admin").t("title")).toBe("Адмін");
  });

  it("isReady is false for a namespace whose load failed (the key renders)", async () => {
    await getI18n.bindServerHooks({ locale: "en", ns: "missing" });
    const r = useI18n("missing");
    expect([r.isReady, r.isLoading, r.isFetching, r.t("x")]).toEqual([false, false, false, "x"]);
  });

  it("a namespace a list loaded with others reads from that instance", async () => {
    await getI18n.bindServerHooks({ locale: "uk", ns: ["default", "admin"] });
    expect(useI18n("admin").t("title")).toBe("Адмін");
    expect(asked.filter((k) => k === "uk:admin")).toEqual(["uk:admin"]);
  });

  it("a namespace of the `namespaces` option is loaded by every binding call", async () => {
    const withAdmin = createGetI18n({ ...options, namespaces: ["default", "admin"] });
    await withAdmin.bindServerHooks({ locale: "uk" });
    expect(useI18n("admin").t("title")).toBe("Адмін");
    expect(html(T({ i18nKey: "title", ns: "admin" }))).toBe("<p>Адмін</p>");
  });
});

describe("isFallback: a fallback locale's catalog alone", () => {
  it("the locale's own catalog failed, the fallback's in → ready and fallback", async () => {
    await getI18n.bindServerHooks({ locale: "uk", ns: "shop" });
    const r = useI18n("shop");
    expect([r.isReady, r.isFetching, r.isFallback, r.t("title")]).toEqual([
      true,
      false,
      true,
      "Shop",
    ]);
  });

  it("the locale's own catalog in → false", async () => {
    await getI18n.bindServerHooks({ locale: "uk", ns: "admin" });
    expect(useI18n("admin").isFallback).toBe(false);
  });

  it("the locale is the fallback locale → false", async () => {
    await getI18n.bindServerHooks({ locale: "en", ns: "shop" });
    expect(useI18n("shop").isFallback).toBe(false);
  });

  it("no usable catalog → false (isReady covers it)", async () => {
    await getI18n.bindServerHooks({ locale: "uk", ns: "missing" });
    expect([useI18n("missing").isReady, useI18n("missing").isFallback]).toEqual([false, false]);
  });

  it("a bare read over several namespaces, one fallback-only → true", async () => {
    const withShop = createGetI18n({ ...options, namespaces: ["default", "shop"] });
    await withShop.bindServerHooks({ locale: "uk" });
    expect([useI18n().isReady, useI18n().isFallback]).toEqual([true, true]);
  });
});

describe("a namespace no getI18n() call of the request loaded", () => {
  const NOT_LOADED = (call: string) =>
    `[@comvi/next] \`${call}\` in a Server Component: no binding call of this request has loaded the namespace "admin" before this component: load it where the page or layout binds, \`await getI18n.bindServerHooks({ locale, ns: ["default", "admin"] })\``;

  it("useI18n(ns) and <T ns> throw, loading nothing, outside a render (an async component after an await)", async () => {
    await getI18n.bindServerHooks({ locale: "en" });
    expect(() => useI18n("admin")).toThrow(NOT_LOADED('useI18n("admin")'));
    expect(() => T({ i18nKey: "title", ns: "admin" })).toThrow(NOT_LOADED('<T ns="admin">'));
    expect(asked).not.toContain("en:admin");
  });

  it("useI18n(ns) and <T ns> throw the same inside a render (a component that is not async), loading nothing", async () => {
    await getI18n.bindServerHooks({ locale: "uk" });
    for (const C of [
      () => createElement("b", null, useI18n("admin").t("title") as string),
      () => T({ i18nKey: "title", ns: "admin" }) as ReactElement,
    ]) {
      const errors: unknown[] = [];
      await prerender(createElement("p", null, createElement(C)), {
        onError: (e) => void errors.push(e),
      }).catch((e: unknown) => errors.push(e));
      expect(String(errors[0])).toContain(
        'in a Server Component: no binding call of this request has loaded the namespace "admin"',
      );
    }
    expect(asked).not.toContain("uk:admin");
  });
});

describe("while the request's getI18n() is still loading", () => {
  it("a server hook names the call to await, with no namespace", async () => {
    const pending = getI18n.bindServerHooks({ locale: "en" });
    expect(() => useI18n()).toThrow(
      "[@comvi/next] `useI18n()` in a Server Component: the binding call of this request has not loaded its catalogs before this component: the binding belongs in this page or layout, awaited before it renders the component: `await getI18n.bindServerHooks({ locale })`",
    );
    expect(() => T({ i18nKey: "hi" })).toThrow(
      "[@comvi/next] `<T>` in a Server Component: the binding call",
    );
    await pending;
  });
});

describe("only a binding feeds the hooks", () => {
  const TWO =
    '[@comvi/next] getI18n.bindServerHooks({ locale: "en" }) in a request bound to "uk": the server useI18n(), useLocale() and <T> render one locale. Bind the URL\'s locale only (the [locale] param), in this page or layout; read another locale with the t of a plain getI18n({ locale }) call, which does not feed the hooks';

  it("a plain getI18n() call does not feed the hooks: they throw, they never render its locale", async () => {
    await getI18n({ locale: "en" });
    expect(() => useI18n()).toThrow(`[@comvi/next] \`useI18n\` ${NONE}`);
    expect(() => useLocale()).toThrow(NONE);
    expect(() => T({ i18nKey: "hi" })).toThrow(NONE);
  });

  it("the wrong-locale sequence: a preview's getI18n({ locale: 'en' }) on a request bound to uk changes nothing", async () => {
    await getI18n.bindServerHooks({ locale: "uk" });
    const preview = await getI18n({ locale: "en" });
    expect(preview.t("hi", { name: "A" })).toBe("Hello, A!");
    expect(useLocale()).toBe("uk");
    expect(useI18n().t("hi", { name: "A" })).toBe("Привіт, A!");
    expect(html(T({ i18nKey: "hi", name: "A" }))).toBe("<p>Привіт, A!</p>");
  });

  it("the preview before the binding: the same", async () => {
    await getI18n({ locale: "en", ns: "admin" });
    await getI18n.bindServerHooks({ locale: "uk" });
    expect(useI18n().t("hi", { name: "A" })).toBe("Привіт, A!");
  });

  it("a namespace only a plain getI18n() call loaded is not read: it throws, not the key", async () => {
    await getI18n.bindServerHooks({ locale: "uk" });
    await getI18n({ locale: "uk", ns: "admin" });
    expect(() => useI18n("admin")).toThrow(
      'no binding call of this request has loaded the namespace "admin"',
    );
  });

  it("the same locale bound again, with other namespaces, adds them", async () => {
    await getI18n.bindServerHooks({ locale: "uk" });
    expect(useLocale()).toBe("uk");
    await getI18n.bindServerHooks({ locale: "uk", ns: "admin" });
    expect(useI18n().t("hi", { name: "A" })).toBe("Привіт, A!");
    expect(useI18n("admin").t("title")).toBe("Адмін");
  });

  it("a second locale bound: that call throws, and every hook read after it", async () => {
    await getI18n.bindServerHooks({ locale: "uk" });
    expect(useI18n().t("hi", { name: "A" })).toBe("Привіт, A!");
    await expect(getI18n.bindServerHooks({ locale: "en" })).rejects.toThrow(
      '[@comvi/next] getI18n.bindServerHooks() for "en" in a request bound to "uk": bind the route\'s locale only, with one helper',
    );
    expect(() => useI18n()).toThrow(TWO);
    expect(() => useLocale()).toThrow(TWO);
    expect(() => T({ i18nKey: "hi" })).toThrow(TWO);
  });

  it("a request that uses no server hook may call getI18n() for two locales", async () => {
    const uk = await getI18n({ locale: "uk" });
    const en = await getI18n({ locale: "en" });
    expect([uk.t("hi", { name: "A" }), en.t("hi", { name: "A" })]).toEqual([
      "Привіт, A!",
      "Hello, A!",
    ]);
  });

  it("a binding of a second createGetI18n() helper throws; a plain call of it does not", async () => {
    const other = createGetI18n(options);
    await getI18n.bindServerHooks({ locale: "uk" });
    await other({ locale: "uk" });
    expect(useLocale()).toBe("uk");
    await expect(other.bindServerHooks({ locale: "uk" })).rejects.toThrow(
      '[@comvi/next] getI18n.bindServerHooks() of a second createGetI18n() helper in a request bound to "uk"',
    );
    expect(() => useI18n()).toThrow(
      "[@comvi/next] getI18n.bindServerHooks() of a second createGetI18n() helper: the server useI18n(), useLocale() and <T> read one helper's catalogs. Bind with one helper; read with the other's t",
    );
  });
});

describe("the request's instance switched with setLocale()", () => {
  const SWITCHED =
    '[@comvi/next] the bound i18n instance of this request was switched to "en" with setLocale(), and the server useI18n(), useLocale() and <T> render the bound locale, "uk": the locale is the URL\'s. Navigate to switch it, or read another locale with the t of getI18n({ locale })';

  it("through getI18n()'s i18n: every server hook throws, none renders English", async () => {
    const { i18n } = await getI18n.bindServerHooks({ locale: "uk" });
    expect(await i18n.setLocale("en")).toBeUndefined();
    expect(() => useI18n()).toThrow(SWITCHED);
    expect(() => useLocale()).toThrow(SWITCHED);
    expect(() => T({ i18nKey: "hi", name: "A" })).toThrow(SWITCHED);
  });

  it("through the i18n the hook returns: the same", async () => {
    await getI18n.bindServerHooks({ locale: "uk" });
    const { i18n } = useI18n() as unknown as {
      i18n: { setLocale: (l: string) => Promise<unknown> };
    };
    await i18n.setLocale("en");
    expect(() => useI18n().t("hi", { name: "A" })).toThrow(SWITCHED);
    expect(() => useLocale()).toThrow(SWITCHED);
  });
});

describe("every read resolves its namespace against what the request's calls loaded", () => {
  const NOT_LOADED = (call: string, ns: string) =>
    `[@comvi/next] \`${call}\` in a Server Component: no binding call of this request has loaded the namespace "${ns}" before this component`;

  it("a per-call ns override reads the instance that loaded it", async () => {
    await getI18n.bindServerHooks({ locale: "uk" });
    await getI18n.bindServerHooks({ locale: "uk", ns: "admin" });
    expect(useI18n().t("title", { ns: "admin" })).toBe("Адмін");
    expect(useI18n("admin").t("hi", { name: "A", ns: "default" })).toBe("Привіт, A!");
  });

  it("a per-call ns override of a namespace no call loaded throws, not the key", async () => {
    await getI18n.bindServerHooks({ locale: "uk" });
    expect(() => useI18n().t("title", { ns: "admin" })).toThrow(NOT_LOADED("useI18n()", "admin"));
  });

  it("a helper whose `namespaces` leave out default: a bare read throws until a call loads default", async () => {
    const adminOnly = createGetI18n({ ...options, namespaces: ["admin"] });
    await adminOnly.bindServerHooks({ locale: "uk" });
    expect(useI18n("admin").t("title")).toBe("Адмін");
    expect(() => useI18n()).toThrow(NOT_LOADED("useI18n()", "default"));
    expect(() => T({ i18nKey: "hi", name: "A" })).toThrow(NOT_LOADED("<T>", "default"));
    await adminOnly.bindServerHooks({ locale: "uk", ns: "default" });
    expect(useI18n().t("hi", { name: "A" })).toBe("Привіт, A!");
  });

  it("a bare read's isReady counts default and the helper's `namespaces`, not another call's failed namespace", async () => {
    await getI18n.bindServerHooks({ locale: "uk", ns: ["default", "missing"] });
    expect(useI18n().isReady).toBe(true);
    expect(useI18n("missing").isReady).toBe(false);
  });
});

describe("a translator kept from the hook checks the binding on every call", () => {
  it("after setLocale() through a plain call's i18n (the same instance): the kept t, the bound T and <T> throw", async () => {
    await getI18n.bindServerHooks({ locale: "uk" });
    const { t, T: BoundT } = useI18n();
    expect(t("hi", { name: "A" })).toBe("Привіт, A!");
    const plain = await getI18n({ locale: "uk" });
    await plain.i18n.setLocale("en");
    expect(() => t("hi", { name: "A" })).toThrow('was switched to "en" with setLocale()');
    expect(() => BoundT({ i18nKey: "hi", name: "A" })).toThrow('was switched to "en"');
    expect(() => T({ i18nKey: "hi", name: "A" })).toThrow('was switched to "en"');
  });

  it("after a conflicting binding the caller caught: the kept t throws", async () => {
    await getI18n.bindServerHooks({ locale: "uk" });
    const { t } = useI18n();
    await getI18n.bindServerHooks({ locale: "en" }).catch(() => {});
    expect(() => t("hi", { name: "A" })).toThrow(
      'getI18n.bindServerHooks({ locale: "en" }) in a request bound to "uk"',
    );
  });
});

describe("a binding needs the route's locale", () => {
  it("a conflicting binding before any hook read: it rejects, and the first hook read throws", async () => {
    await getI18n.bindServerHooks({ locale: "uk" });
    await expect(getI18n.bindServerHooks({ locale: "en" })).rejects.toThrow(
      'for "en" in a request bound to "uk"',
    );
    expect(() => useLocale()).toThrow(
      'getI18n.bindServerHooks({ locale: "en" }) in a request bound to "uk"',
    );
  });

  it("bindServerHooks() without a locale throws, binding nothing", async () => {
    await expect(
      (getI18n.bindServerHooks as unknown as (o: object) => Promise<unknown>)({}),
    ).rejects.toThrow(
      "[@comvi/next] a binding needs the route's locale: getI18n.bindServerHooks({ locale })",
    );
    expect(() => useLocale()).toThrow("nothing has bound one before this component");
  });
});

describe("binding input from JavaScript", () => {
  const NEEDS =
    "[@comvi/next] a binding needs the route's locale: getI18n.bindServerHooks({ locale })";
  const bindJs = getI18n.bindServerHooks as unknown as (o?: object) => Promise<unknown>;
  const getJs = getI18n as unknown as (...a: unknown[]) => Promise<unknown>;

  it.each([null, "", 7, undefined])(
    "locale %j: throws before any request API is read, binding nothing (never the default)",
    async (locale) => {
      await expect(bindJs({ locale })).rejects.toThrow(NEEDS);
      expect(() => useLocale()).toThrow("nothing has bound one before this component");
    },
  );

  it("no argument: throws", async () => {
    await expect(bindJs()).rejects.toThrow(NEEDS);
  });

  it("getI18n() binds nothing: a stray bind: true, or a second argument (.map(getI18n))", async () => {
    await getJs({ locale: "uk", bind: true });
    await getJs({ locale: "uk" }, 0, true);
    expect(() => useLocale()).toThrow("nothing has bound one before this component");
  });
});

describe("a translator kept across renders", () => {
  const KEPT = "[@comvi/next] a t, has or <T> of the server useI18n() kept from another render";

  it("called in a later render bound to another locale: throws, never the first render's locale", async () => {
    await getI18n.bindServerHooks({ locale: "en" });
    const { t, T: BoundT } = useI18n();
    scope.memo = new Map();
    await getI18n.bindServerHooks({ locale: "uk" });
    expect(() => t("hi", { name: "A" })).toThrow(KEPT);
    // The bound T is one component per namespace: it reads the render it renders in.
    expect(html(BoundT({ i18nKey: "hi", name: "A" }))).toBe("<p>Привіт, A!</p>");
  });

  it("called in a later render with no binding: throws", async () => {
    await getI18n.bindServerHooks({ locale: "en" });
    const { t } = useI18n();
    scope.memo = new Map();
    expect(() => t("hi", { name: "A" })).toThrow(KEPT);
  });

  it("called later in the same render (after an await): works", async () => {
    await getI18n.bindServerHooks({ locale: "uk" });
    const { t } = useI18n();
    await getI18n.bindServerHooks({ locale: "uk", ns: "admin" });
    expect(t("hi", { name: "A" })).toBe("Привіт, A!");
  });
});

describe("a per-call ns is the params' own property, read once", () => {
  it("an inherited ns is no ns: the hook's namespace reads", async () => {
    await getI18n.bindServerHooks({ locale: "uk" });
    const p = Object.assign(Object.create({ ns: "shop" }), { name: "A" });
    expect(useI18n().t("hi", p)).toBe("Привіт, A!");
  });

  it("an accessor ns is read once: the namespace it named is the one translated", async () => {
    await getI18n.bindServerHooks({ locale: "uk", ns: ["default", "admin"] });
    let reads = 0;
    const p = {
      get ns() {
        return reads++ ? "default" : "admin";
      },
    };
    expect(useI18n().t("title", p)).toBe("Адмін");
    expect(reads).toBe(1);
  });
});
