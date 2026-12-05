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
  'in a Server Component reads the locale of this request\'s getI18n() call, and none has run before this component: call `await getI18n({ locale })` in the page or layout that renders it (a page and its layout render independently), or add "use client" at the top of this file. In a "use cache" function, call it in that function: it has a scope of its own';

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
    await getI18n({ locale: "uk" });
    expect(useLocale()).toBe("uk");
    scope.memo = new Map();
    expect(() => useLocale()).toThrow(NONE);
  });
});

describe("after getI18n({ locale })", () => {
  it("useI18n(): t, locale, dir, i18n and the flags of a finished server render", async () => {
    const { i18n } = await getI18n({ locale: "uk" });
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

  it("setLocale() throws: the locale is the URL's", async () => {
    await getI18n({ locale: "uk" });
    expect(() => useI18n().setLocale("en")).toThrow(
      "[@comvi/next] setLocale() in a Server Component: the locale is the URL's. Navigate to switch it (<Link locale>, useLocalizedRouter() in a Client Component)",
    );
  });

  it("<T>: a tag by a prop, by components, and the bound <T>", async () => {
    await getI18n({ locale: "uk" });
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

  it("a namespace the request loaded reads from its instance", async () => {
    await getI18n({ locale: "en", ns: "admin" });
    expect(useI18n("admin").t("title")).toBe("Admin");
    expect(html(T({ i18nKey: "title", ns: "admin" }))).toBe("<p>Admin</p>");
  });

  it("an instance with more namespaces serves each of them", async () => {
    await getI18n({ locale: "uk", ns: ["admin", "default"] });
    expect(useI18n().t("hi", { name: "A" })).toBe("Привіт, A!");
    expect(useI18n("admin").t("title")).toBe("Адмін");
  });

  it("isReady is false for a namespace whose load failed (the key renders)", async () => {
    await getI18n({ locale: "en", ns: "missing" });
    const r = useI18n("missing");
    expect([r.isReady, r.isLoading, r.isFetching, r.t("x")]).toEqual([false, false, false, "x"]);
  });

  it("a namespace a list loaded with others reads from that instance", async () => {
    await getI18n({ locale: "uk", ns: ["default", "admin"] });
    expect(useI18n("admin").t("title")).toBe("Адмін");
    expect(asked.filter((k) => k === "uk:admin")).toEqual(["uk:admin"]);
  });

  it("a namespace of the `namespaces` option is loaded by every getI18n() call", async () => {
    const withAdmin = createGetI18n({ ...options, namespaces: ["default", "admin"] });
    await withAdmin({ locale: "uk" });
    expect(useI18n("admin").t("title")).toBe("Адмін");
    expect(html(T({ i18nKey: "title", ns: "admin" }))).toBe("<p>Адмін</p>");
  });
});

describe("a namespace no getI18n() call of the request loaded", () => {
  const NOT_LOADED = (call: string) =>
    `[@comvi/next] \`${call}\` in a Server Component: no getI18n() call of this request has loaded the namespace "admin" before this component: load it in the page or layout that renders it, \`await getI18n({ locale, ns: "admin" })\` (a list for several namespaces)`;

  it("useI18n(ns) and <T ns> throw, loading nothing, outside a render (an async component after an await)", async () => {
    await getI18n({ locale: "en" });
    expect(() => useI18n("admin")).toThrow(NOT_LOADED('useI18n("admin")'));
    expect(() => T({ i18nKey: "title", ns: "admin" })).toThrow(NOT_LOADED('<T ns="admin">'));
    expect(asked).not.toContain("en:admin");
  });

  it("useI18n(ns) and <T ns> throw the same inside a render (a component that is not async), loading nothing", async () => {
    await getI18n({ locale: "uk" });
    for (const C of [
      () => createElement("b", null, useI18n("admin").t("title") as string),
      () => T({ i18nKey: "title", ns: "admin" }) as ReactElement,
    ]) {
      const errors: unknown[] = [];
      await prerender(createElement("p", null, createElement(C)), {
        onError: (e) => void errors.push(e),
      }).catch((e: unknown) => errors.push(e));
      expect(String(errors[0])).toContain(
        'in a Server Component: no getI18n() call of this request has loaded the namespace "admin"',
      );
    }
    expect(asked).not.toContain("uk:admin");
  });
});

describe("while the request's getI18n() is still loading", () => {
  it("a server hook names the call to await, with no namespace", async () => {
    const pending = getI18n({ locale: "en" });
    expect(() => useI18n()).toThrow(
      "[@comvi/next] `useI18n()` in a Server Component: no getI18n() call of this request has loaded its catalogs before this component: call `await getI18n({ locale })` in the page or layout that renders it",
    );
    expect(() => T({ i18nKey: "hi" })).toThrow(
      "[@comvi/next] `<T>` in a Server Component: no getI18n()",
    );
    await pending;
  });
});

describe("one locale per request", () => {
  const TWO =
    '[@comvi/next] this request called getI18n() for "uk" and for "en", and the server useI18n(), useLocale() and <T> read one locale per request: they cannot tell which one this component shows. A request that uses them calls getI18n() for one locale (a layout\'s and generateMetadata\'s calls too). To render text in another locale as well, render it in a Client Component, or in a "use cache" function that calls its own getI18n({ locale }), or read all of the request\'s text with the t of getI18n() instead of the server hooks';

  it("the same locale again, with other namespaces, changes nothing", async () => {
    await getI18n({ locale: "uk" });
    expect(useLocale()).toBe("uk");
    await getI18n({ locale: "uk", ns: "admin" });
    expect(useI18n().t("hi", { name: "A" })).toBe("Привіт, A!");
    expect(useI18n("admin").t("title")).toBe("Адмін");
  });

  it("a second locale after a server hook read: that getI18n() call throws", async () => {
    await getI18n({ locale: "uk" });
    expect(useI18n().t("hi", { name: "A" })).toBe("Привіт, A!");
    await expect(getI18n({ locale: "en" })).rejects.toThrow(TWO);
  });

  it("a second locale before any server hook read: every server hook read throws after it", async () => {
    await getI18n({ locale: "uk" });
    await getI18n({ locale: "en" });
    expect(() => useI18n()).toThrow(TWO);
    expect(() => useLocale()).toThrow(TWO);
    expect(() => T({ i18nKey: "hi" })).toThrow(TWO);
  });

  it("a request that uses no server hook may still call getI18n() for two locales", async () => {
    const uk = await getI18n({ locale: "uk" });
    const en = await getI18n({ locale: "en" });
    expect([uk.t("hi", { name: "A" }), en.t("hi", { name: "A" })]).toEqual([
      "Привіт, A!",
      "Hello, A!",
    ]);
  });

  it("the getI18n() of a second createGetI18n() helper: the server hooks throw", async () => {
    const other = createGetI18n(options);
    await getI18n({ locale: "uk" });
    await other({ locale: "uk" });
    expect(() => useI18n()).toThrow(
      "[@comvi/next] this request called the getI18n() of two createGetI18n() helpers, and the server useI18n(), useLocale() and <T> read one: they cannot tell which one this component uses. Call one helper's getI18n() in a request that uses them, or read with the t of each getI18n() call",
    );
  });
});

describe("the request's instance switched with setLocale()", () => {
  const SWITCHED =
    '[@comvi/next] the i18n instance of this request was switched to "en" with setLocale(), and the server useI18n(), useLocale() and <T> read the locale of the request\'s getI18n() call, "uk": the locale is the URL\'s. Navigate to switch it, or read another locale with the t of getI18n({ locale })';

  it("through getI18n()'s i18n: every server hook throws, none renders English", async () => {
    const { i18n } = await getI18n({ locale: "uk" });
    expect(await i18n.setLocale("en")).toBeUndefined();
    expect(() => useI18n()).toThrow(SWITCHED);
    expect(() => useLocale()).toThrow(SWITCHED);
    expect(() => T({ i18nKey: "hi", name: "A" })).toThrow(SWITCHED);
  });

  it("through the i18n the hook returns: the same", async () => {
    await getI18n({ locale: "uk" });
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
    `[@comvi/next] \`${call}\` in a Server Component: no getI18n() call of this request has loaded the namespace "${ns}" before this component`;

  it("a per-call ns override reads the instance that loaded it", async () => {
    await getI18n({ locale: "uk" });
    await getI18n({ locale: "uk", ns: "admin" });
    expect(useI18n().t("title", { ns: "admin" })).toBe("Адмін");
    expect(useI18n("admin").t("hi", { name: "A", ns: "default" })).toBe("Привіт, A!");
  });

  it("a per-call ns override of a namespace no call loaded throws, not the key", async () => {
    await getI18n({ locale: "uk" });
    expect(() => useI18n().t("title", { ns: "admin" })).toThrow(NOT_LOADED("useI18n()", "admin"));
  });

  it("a helper whose `namespaces` leave out default: a bare read throws until a call loads default", async () => {
    const adminOnly = createGetI18n({ ...options, namespaces: ["admin"] });
    await adminOnly({ locale: "uk" });
    expect(useI18n("admin").t("title")).toBe("Адмін");
    expect(() => useI18n()).toThrow(NOT_LOADED("useI18n()", "default"));
    expect(() => T({ i18nKey: "hi", name: "A" })).toThrow(NOT_LOADED("<T>", "default"));
    await adminOnly({ locale: "uk", ns: "default" });
    expect(useI18n().t("hi", { name: "A" })).toBe("Привіт, A!");
  });

  it("a bare read's isReady counts default and the helper's `namespaces`, not another call's failed namespace", async () => {
    await getI18n({ locale: "uk", ns: ["default", "missing"] });
    expect(useI18n().isReady).toBe(true);
    expect(useI18n("missing").isReady).toBe(false);
  });
});
