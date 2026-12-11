// @vitest-environment node
/**
 * The SERVER `<I18nProvider i18n>` of the `@comvi/next` root (`react-server` build; lot
 * 6a, D2/D3, lot 0a): it hands the internal payload boundary the existing `handover()` and a
 * DEFINED set of serializable settings from the request's instance — `fallbackLocale`,
 * `formats` — and nothing else: no loader, no callback, no credential, no other option. It takes
 * no `client` component: the browser options come from `<I18nClientOptions>` above it; and no
 * `loading` / `suspense` (lot 0d): its payload renders at once; and no `routing`: the routed
 * provider is `@comvi/next/navigation`'s, which hands the browser no routing either (the browser
 * reads the module `withComvi()` generates).
 */
import { isValidElement, type ReactElement } from "react";
import { describe, expect, it } from "vitest";
import { createI18n } from "@comvi/core";
import { handover } from "@comvi/core/ssr";
import { useI18n } from "@comvi/react";
import { renderToString } from "react-dom/server";
import { I18nProvider } from "../src/index.server";
import { I18nProvider as Boundary } from "../src/client/I18nProvider";
import { I18nProvider as RoutedI18nProvider } from "../src/navigation.server";
import { RoutedBoundary } from "../src/routing/Boundary";
import type { ServerInstance } from "../src/server/getI18n";

const routing = { locales: ["en", "uk"], defaultLocale: "en" };
const instance = () =>
  server({
    locale: "uk",
    fallbackLocale: ["en"],
    timeZone: "UTC",
    formats: { number: { price: { style: "currency", currency: "EUR" } } },
    namespaces: ["default"],
    catalogs: { default: { uk: { hi: "Привіт" }, en: { hi: "Hi" } } },
    loader: async () => ({ secret: "server only" }),
    onError: () => {},
    missing: (k) => k,
    now: 5,
  });

/** A test stands in for `getI18n()`: the request's instance is a core instance. */
const server = (o: Parameters<typeof createI18n>[0]) => createI18n(o) as ServerInstance;

const json = (v: unknown) => JSON.parse(JSON.stringify(v));

describe("server <I18nProvider i18n>", () => {
  it("renders the client provider with handover() and the defined settings only", () => {
    const i18n = instance();
    const el = I18nProvider({ i18n, children: "x" }) as ReactElement<Record<string, unknown>>;
    expect(isValidElement(el)).toBe(true);
    expect(el.type).toBe(Boundary);
    expect(el.props.payload).toEqual(handover(i18n));
    expect(el.props.settings).toEqual({
      fallbackLocale: ["en"],
      formats: { number: { price: { style: "currency", currency: "EUR" } } },
    });
    expect(el.props.children).toBe("x");
    // Everything it hands over is data: it survives a JSON round trip unchanged.
    expect(json(el.props.settings)).toEqual(el.props.settings);
    expect(json(el.props.payload)).toEqual(el.props.payload);
  });

  it("an instance without the settings hands over an empty set", () => {
    const i18n = server({ locale: "en", timeZone: "UTC" });
    const el = I18nProvider({ i18n, children: null }) as ReactElement<Record<string, unknown>>;
    expect(el.props.settings).toEqual({});
    expect("routing" in el.props && el.props.routing !== undefined).toBe(false);
  });

  it("hands the boundary exactly payload, settings and children", () => {
    const i18n = instance();
    const el = I18nProvider({
      i18n,
      children: "x",
      // An option the server provider does not take never reaches the browser.
      ...({ other: () => null } as object),
    }) as ReactElement<Record<string, unknown>>;
    expect(Object.keys(el.props).sort()).toEqual(["children", "payload", "settings"]);
  });

  it("development: a `routing` prop throws COMVI_ROUTED_PROVIDER, naming @comvi/next/navigation", () => {
    const i18n = instance();

    const render = () => I18nProvider({ i18n, children: "x", ...({ routing } as object) });

    expect(render).toThrow(
      new TypeError(
        '[@comvi/next] COMVI_ROUTED_PROVIDER: the <I18nProvider> of @comvi/next takes no `routing`. With locale routing, import the provider (and <Link>, the navigation hooks) from @comvi/next/navigation: `import { I18nProvider } from "@comvi/next/navigation"`',
      ),
    );
  });
});

describe("server <I18nProvider i18n routing> of @comvi/next/navigation", () => {
  it("renders the routed boundary with payload, settings, children and (development) the routing's hash: no routing in the props", () => {
    const i18n = instance();

    const el = RoutedI18nProvider({ i18n, routing, children: "x" }) as ReactElement<
      Record<string, unknown>
    >;

    expect(el.type).toBe(RoutedBoundary);
    expect(Object.keys(el.props).sort()).toEqual(["children", "h", "payload", "settings"]);
    expect(el.props.payload).toEqual(handover(i18n));
  });

  it.each([
    ["loading", "…"],
    ["suspense", true],
  ] as const)(
    "development: the removed `%s` prop throws, saying why and what shows a lazy namespace",
    (k, v) => {
      const i18n = instance();
      expect(() => I18nProvider({ i18n, children: "x", ...({ [k]: v } as object) })).toThrow(
        new TypeError(
          `[@comvi/next] <I18nProvider ${k}> is removed: the server provider renders its payload at once, so there is no first paint to gate. A lazy namespace shows its own placeholder: \`const { isLoading } = useI18n(ns)\``,
        ),
      );
    },
  );

  it("development: the removed `client` prop throws, naming <I18nClientOptions> and where it goes", () => {
    const i18n = instance();
    expect(() =>
      I18nProvider({ i18n, children: "x", ...({ client: () => null } as object) }),
    ).toThrow(
      new TypeError(
        '[@comvi/next] <I18nProvider client> is removed: give the browser instance\'s options to <I18nClientOptions> in a "use client" module, rendered above the outermost <I18nProvider> (in the root layout)',
      ),
    );
  });
});

describe("explicit params (defaultParams removed, owner decision 2026-11-11)", () => {
  it("Server and Client Components render the same text with the params each call passes", () => {
    const i18n = server({
      locale: "en",
      timeZone: "UTC",
      catalogs: { default: { en: { hi: "Welcome to {brand}" } } },
    });
    const Client = () => <p>{useI18n().t("hi", { brand: "Comvi" }) as string}</p>;
    const el = I18nProvider({ i18n, children: <Client /> }) as ReactElement<
      Record<string, unknown>
    >;
    expect(el.props.settings).toEqual({});
    expect(renderToString(el)).toBe(`<p>${i18n.t("hi", { brand: "Comvi" })}</p>`);
  });
});
