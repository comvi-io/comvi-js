/**
 * Routing contract 5.3 in the composables and the head (lot C1): a locale where the page is
 * switched off gives `""` from the path helpers and the switch, silently; `<NuxtLinkLocale>`
 * is inert there; the alternates leave that locale out. A page outside i18n has ONE URL, its
 * unprefixed key path, in every locale and in every link (a switch included), and no
 * alternates. The module's table in a real vue-router.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NuxtPage } from "@nuxt/schema";
import { createMemoryHistory, createRouter, type RouteRecordRaw } from "vue-router";
import { mount } from "@vue/test-utils";
import { useLocalePath } from "../src/runtime/composables/useLocalePath";
import { useSwitchLocalePath } from "../src/runtime/composables/useSwitchLocalePath";
import { useLocaleHead } from "../src/runtime/composables/useLocaleHead";
import { useLocaleRoute } from "../src/runtime/composables/useLocaleRoute";
import NuxtLinkLocale from "../src/runtime/components/NuxtLinkLocale";
import { generateRoutes } from "../src/routes";
import type { LocalePrefixMode, PathnamesMap } from "../src/runtime/_vendor/locale-routing";
import { mockRuntimeConfig, resetMocks, setMockRoute, setRouterOverride } from "./mocks/nuxt-app";
import { setPathnames } from "./mocks/comvi-pathnames";
import { useState } from "#app";

const LOCALES = ["en", "de", "uk"];
const MAP: PathnamesMap = {
  "/admin": false,
  "/about": { de: false, uk: "/pro-nas" },
};
const PAGES = (): NuxtPage[] => [
  { name: "index", path: "/" },
  { name: "about", path: "/about" },
  { name: "admin", path: "/admin" },
];

function app(mode: Exclude<LocalePrefixMode, "never"> = "as-needed") {
  const pages = PAGES();
  const { map, tables } = generateRoutes(
    pages,
    { pathnames: MAP, locales: LOCALES, defaultLocale: "en", localePrefix: mode },
    {},
  );
  setPathnames(structuredClone(map), { unprefixed: [], names: tables.names });
  mockRuntimeConfig.public.comvi.localePrefix = mode;
  const router = createRouter({
    history: createMemoryHistory(),
    routes: pages.map((p) => ({ path: p.path, name: p.name, component: {} })) as RouteRecordRaw[],
  });
  setRouterOverride(router);
  return router;
}

function on(url: string, locale = "en", mode?: Exclude<LocalePrefixMode, "never">) {
  const router = app(mode);
  const r = router.resolve(url);
  setMockRoute({
    name: String(r.name),
    path: r.path,
    fullPath: url,
    params: {},
    matched: r.matched as never,
  });
  useState("i18n-locale", () => locale).value = locale;
}

beforeEach(() => {
  resetMocks();
  mockRuntimeConfig.public.comvi.locales = LOCALES;
  mockRuntimeConfig.public.comvi.localeObjects = {};
});
afterEach(() => setRouterOverride(null));

describe("a locale where the page is switched off", () => {
  it('path helpers and the switch give "", with no warning', () => {
    const warn = vi.spyOn(console, "warn");
    vi.stubGlobal("__COMVI_TEST_DEV__", true);
    on("/about");
    expect(useLocalePath()("/about", "de")).toBe("");
    expect(useLocalePath()({ name: "about" }, "de")).toBe("");
    expect(useSwitchLocalePath()("de")).toBe("");
    expect(useSwitchLocalePath()("uk")).toBe("/uk/pro-nas");
    expect(useLocaleRoute()("/about", "de")).toBeUndefined();
    expect(warn).not.toHaveBeenCalled();
  });

  it("<NuxtLinkLocale locale> is inert there", () => {
    on("/about");
    const wrapper = mount(NuxtLinkLocale, {
      props: { to: "/about", locale: "de" },
      slots: { default: () => "Deutsch" },
    });
    expect(wrapper.findComponent({ name: "NuxtLink" }).exists()).toBe(false);
    expect(wrapper.find("a").attributes()).toMatchObject({
      role: "link",
      "aria-disabled": "true",
      "data-comvi-disabled": "",
    });
  });

  it('the documented switcher <NuxtLinkLocale :to="switchLocalePath(l)" :locale="l"> is inert on "", never a link to the locale\'s home', () => {
    on("/about");
    const to = useSwitchLocalePath()("de");
    expect(to).toBe("");
    for (const props of [{ to, locale: "de" }, { to }] as { to: string; locale: string }[]) {
      const wrapper = mount(NuxtLinkLocale, { props, slots: { default: () => "Deutsch" } });
      expect(wrapper.findComponent({ name: "NuxtLink" }).exists()).toBe(false);
      expect(wrapper.find("a").attributes("href")).toBeUndefined();
      expect(wrapper.find("a").attributes("aria-disabled")).toBe("true");
    }
  });

  it("the alternates leave the locale out", () => {
    on("/about");
    const head = useLocaleHead({ baseUrl: "https://x.test" }).value as {
      link: Array<Record<string, string>>;
    };
    expect(head.link).toEqual([
      { rel: "canonical", href: "https://x.test/about" },
      { rel: "alternate", hreflang: "en", href: "https://x.test/about" },
      { rel: "alternate", hreflang: "uk", href: "https://x.test/uk/pro-nas" },
      { rel: "alternate", hreflang: "x-default", href: "https://x.test/about" },
    ]);
  });
});

describe("a page outside i18n: one URL, its unprefixed key path; no switch", () => {
  it.each(["as-needed", "always"] as const)(
    "%s: every plain link is /admin; a switch is inert",
    (mode) => {
      on("/admin", "de", mode);
      for (const locale of LOCALES) {
        expect(useLocalePath()("/admin", locale)).toBe("/admin");
        expect(useLocalePath()({ name: "admin" }, locale)).toBe("/admin");
        // A named switch to another locale on a page outside i18n has no URL (core review round).
        expect(useSwitchLocalePath()(locale)).toBe(locale === "de" ? "/admin" : "");
      }
      const inert = mount(NuxtLinkLocale, {
        props: { to: "/admin", locale: "uk" },
        slots: { default: () => "Admin" },
      });
      expect(inert.find("a").attributes()).toMatchObject({ "aria-disabled": "true" });
      expect(inert.find("a").attributes("href")).toBeUndefined();
      const plain = mount(NuxtLinkLocale, {
        props: { to: "/admin" },
        slots: { default: () => "A" },
      });
      expect(plain.find("a").attributes("href")).toBe("/admin");
    },
  );

  it("no canonical, no alternates", () => {
    on("/admin", "de");
    const head = useLocaleHead({ baseUrl: "https://x.test" }).value as { link?: unknown[] };
    expect(head.link).toBeUndefined();
  });
});
