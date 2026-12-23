import { describe, expectTypeOf, it } from "vitest";
import type { H3Event } from "h3";
import type { Loader, OnError, Plugin } from "@comvi/core";
import type {
  NuxtI18nOptions,
  I18nOptionsFactory,
  I18nOptionsContext,
  NuxtI18nFileOptions,
  LocaleObject,
} from "../src/types";
import { cdn, defineI18nOptions } from "../src/runtime/i18n";
import type { CdnFallback } from "@comvi/core/cdn";
import type { useTranslation } from "../src/runtime/server/utils/useTranslation";

describe("nuxt.config's comvi: data only, written once", () => {
  it("requires the time zone", () => {
    // @ts-expect-error -- `timeZone` is required.
    const missing: NuxtI18nOptions = { locales: ["en"], defaultLocale: "en" };
    const ok: NuxtI18nOptions = {
      locales: ["en", { code: "uk", language: "uk-UA" }],
      defaultLocale: "en",
      timeZone: "UTC",
      fallbackLocale: "en",
      namespaces: ["common"],
      messages: { en: { home: { title: "Hello" } } },
      formats: { number: { money: { style: "currency", currency: "EUR" } } },
    };
    void [missing, ok];
  });

  it("has none of 0.7's removed options", () => {
    const base = { locales: ["en"], defaultLocale: "en", timeZone: "UTC" };
    // @ts-expect-error -- `defaultParams` is gone: params go to `t()`.
    const a: NuxtI18nOptions = { ...base, defaultParams: { brand: "Comvi" } };
    // @ts-expect-error -- `setup` is gone: `plugins` / `onError` of the options file.
    const b: NuxtI18nOptions = { ...base, setup: "./comvi.setup.ts" };
    // @ts-expect-error -- `apiKey` is gone: a private route reads its own key.
    const c: NuxtI18nOptions = { ...base, apiKey: "k" };
    // @ts-expect-error -- `ns` is `namespaces`.
    const d: NuxtI18nOptions = { ...base, ns: ["admin"] };
    // @ts-expect-error -- a locale's `iso` is `language`.
    const e: NuxtI18nOptions = { ...base, locales: [{ code: "uk", iso: "uk-UA" }] };
    void [a, b, c, d, e];
  });

  it("a locale's retired `iso` is not a key of LocaleObject", () => {
    expectTypeOf<Extract<keyof LocaleObject, "iso">>().toBeNever();
  });
});

describe("comvi.i18n.ts: defineI18nOptions((event) => options)", () => {
  it("gets the request's event on a server, undefined in the browser, and returns functions", () => {
    const factory = defineI18nOptions((event) => {
      expectTypeOf(event).toEqualTypeOf<H3Event | undefined>();
      return { loader: async () => ({}), onError: () => {}, missing: (key) => key, plugins: [] };
    });
    expectTypeOf(factory).toEqualTypeOf<I18nOptionsFactory>();
    expectTypeOf<NuxtI18nFileOptions["loader"]>().toEqualTypeOf<Loader | undefined>();
    expectTypeOf<NuxtI18nFileOptions["onError"]>().toEqualTypeOf<OnError | undefined>();
    expectTypeOf<NuxtI18nFileOptions["plugins"]>().toEqualTypeOf<readonly Plugin[] | undefined>();
  });

  it("takes no data: the locale, catalogs and the zone are nuxt.config's", () => {
    // @ts-expect-error -- `locale` is the module's (the request's, the payload's).
    defineI18nOptions(() => ({ locale: "en" }));
    // @ts-expect-error -- catalogs are `comvi.messages` or the loader's.
    defineI18nOptions(() => ({ messages: { en: {} } }));
  });
});

describe("comvi.catalogs and the factory's catalogs", () => {
  it("comvi.catalogs takes a dir and a fileTemplate, nothing else", () => {
    const base = { locales: ["en"], defaultLocale: "en", timeZone: "UTC" };
    const ok: NuxtI18nOptions = {
      ...base,
      catalogs: { dir: "./i18n/locales", fileTemplate: "{languageTag}/{namespace}.json" },
    };
    // @ts-expect-error -- `dir` is required.
    const a: NuxtI18nOptions = { ...base, catalogs: {} };
    // @ts-expect-error -- an object, not the directory alone.
    const b: NuxtI18nOptions = { ...base, catalogs: "./i18n/locales" };
    void [ok, a, b];
  });

  it("the factory's second argument → catalogs as cdn()'s fallback takes them", () => {
    defineI18nOptions((event, { catalogs }) => {
      expectTypeOf(catalogs).toEqualTypeOf<Readonly<Record<string, CdnFallback>>>();
      return { loader: cdn("https://cdn.example.com", { fallback: catalogs }) };
    });
  });

  it("the factory called with the event alone → still type-checks (0.8.0 callers)", () => {
    const options = defineI18nOptions(() => ({}))(undefined);

    expectTypeOf(options).toEqualTypeOf<NuxtI18nFileOptions>();
  });

  it("a factory typed as I18nOptionsFactory, one parameter → assignable", () => {
    const factory: I18nOptionsFactory = (event) => ({ onError: () => void event });

    expectTypeOf(factory).parameter(1).toEqualTypeOf<I18nOptionsContext | undefined>();
  });
});

describe("useTranslation(event)", () => {
  it("returns t, locale, dir and the instance", () => {
    type R = Awaited<ReturnType<typeof useTranslation>>;
    expectTypeOf<R["locale"]>().toEqualTypeOf<string>();
    expectTypeOf<R["dir"]>().toEqualTypeOf<"ltr" | "rtl">();
    expectTypeOf<keyof R>().toEqualTypeOf<"t" | "locale" | "dir" | "i18n">();
  });

  it("takes any namespace name without generated catalogs, a string variable too", () => {
    const calls = (use: typeof useTranslation, event: H3Event, name: string) => [
      use(event, { ns: "not-declared-anywhere" }),
      use(event, { ns: name }),
    ];
    expectTypeOf(calls).toBeFunction();
  });

  it("without generated catalogs a type argument needs no `ns` (no new restriction; tests/types-typed has the generated rule)", () => {
    const calls = (use: typeof useTranslation, event: H3Event) => [
      use<"shop">(event, { ns: "shop" }),
      use(event),
      use(event, { locale: "en" }),
      use<"shop">(event),
      use<"shop">(event, { locale: "en" }),
    ];
    expectTypeOf(calls).toBeFunction();
  });
});

describe("useLocaleParams (5.2): decoded values per locale, a value, a ref or a getter", () => {
  it("has the plan's shape", () => {
    type Fn = typeof import("../src/runtime/composables/useLocaleParams").useLocaleParams;
    type Params = import("../src/module").LocaleParamsValue;
    expectTypeOf<Fn>().toEqualTypeOf<(value: import("vue").MaybeRefOrGetter<Params>) => void>();
    expectTypeOf<{ de: { slug: string; path: string[] } }>().toMatchTypeOf<Params>();
    // @ts-expect-error -- a number is no parameter value.
    const bad: Params = { de: { id: 7 } };
    void bad;
  });
});

describe("review R4 #3/#6: the module root names what an app must name, and nothing internal", () => {
  it("exports the option and value types its signatures use", () => {
    expectTypeOf<import("../src/module").DomainConfig>().toMatchTypeOf<{
      domain: string;
      defaultLocale: string;
      locales: readonly string[];
    }>();
    expectTypeOf<import("../src/module").PathnamesMap>().toEqualTypeOf<
      NonNullable<NuxtI18nOptions["pathnames"]>
    >();
    expectTypeOf<import("../src/module").UseTranslationOptions>().toMatchTypeOf<{
      locale?: string;
    }>();
  });

  it("exports no internal normalized shape, and no LocaleParams (Next's component name)", () => {
    // @ts-expect-error -- `LocaleParamsValue` is the type's name, as in @comvi/next.
    type A = import("../src/module").LocaleParams;
    // @ts-expect-error -- internal.
    type B = import("../src/module").ResolvedLocaleCookie;
    // @ts-expect-error -- internal.
    type C = import("../src/module").ResolvedLocaleDetection;
    // @ts-expect-error -- `NuxtI18nOptions` is the option shape.
    type D = import("../src/module").ModuleOptions;
    // @ts-expect-error -- internal (the routing the module bakes).
    type E = import("../src/module").NuxtI18nRuntimeConfig;
    expectTypeOf<[A, B, C, D, E]>().not.toBeNever();
  });
});

describe("useLocales(): read-only locale objects", () => {
  it("a field of a listed locale cannot be assigned", async () => {
    const { useLocales } = await import("../src/runtime/composables/useLocales");
    // Type level only (never called: the objects are frozen at run time too).
    const assign = () => {
      const [first] = useLocales();
      // @ts-expect-error `name` is readonly: the objects are shared across requests
      first!.name = "x";
      // @ts-expect-error `dir` is readonly
      first!.dir = "rtl";
    };
    expectTypeOf(assign).toBeFunction();
  });
});

describe("`definePageMeta({ localeParams })`", () => {
  it("is typed: the values, a promise of them, null or undefined; no other shape", async () => {
    await import("../src/runtime/plugin");
    type PageMeta = import("#app").PageMeta;
    const ok: PageMeta[] = [
      { localeParams: () => ({ de: { slug: "hallo" } }) },
      { localeParams: async (route) => ({ de: { slug: String(route.params.slug) } }) },
      { localeParams: () => null },
      { localeParams: async () => undefined },
    ];
    // @ts-expect-error -- the parameters by name, not the slug alone
    const slug: PageMeta = { localeParams: () => ({ de: "hallo" }) };
    // @ts-expect-error -- a function: the values are read per navigation
    const object: PageMeta = { localeParams: { de: { slug: "hallo" } } };
    void [ok, slug, object];
  });
});
