/**
 * The locale on screen when a client navigation starts is read at its start, never from a value
 * cached by an earlier navigation: a `setLocale()` outside a navigation changes it too, so a
 * switch link back to the locale before it is a switch and records.
 */
import { beforeEach, expect, it } from "vitest";
import { h } from "vue";
import { createMemoryHistory, createRouter } from "vue-router";
import middleware from "../src/runtime/middleware/i18n.global";
import {
  mockRuntimeConfig,
  resetMocks,
  setMockCookie,
  setMockI18n,
  setMockRoute,
  setRouterOverride,
} from "./mocks/nuxt-app";
import { useCookie } from "#app";

const Stub = { render: () => h("div") };
const routes = ["/", "/about", "/contact", "/de", "/de/about", "/de/contact", "/en/contact"].map(
  (path) => ({ path, component: Stub }),
);
const cookie = () => useCookie("comvi_locale").value;
function instance(locale: string) {
  const i = {
    locale,
    async setLocale(next: string) {
      i.locale = next;
      return undefined;
    },
  };
  return i;
}

beforeEach(() => {
  resetMocks();
  mockRuntimeConfig.public.comvi.locales = ["en", "de"];
  mockRuntimeConfig.public.comvi.localePrefix = "as-needed";
});

/** Document load /about (en), maybe one plain navigation, `setLocale("de")`, then the English switch. */
async function run(plainNavigationFirst: boolean) {
  const router = createRouter({ history: createMemoryHistory(), routes });
  await router.push("/about");
  const i18n = instance("en");
  setMockI18n(i18n);
  setMockCookie("comvi_locale", "en");
  router.beforeEach((to, from) => middleware(to, from) as never);
  router.afterEach((to) => setMockRoute({ path: to.path, fullPath: to.fullPath }));
  setRouterOverride(router);
  setMockRoute({ path: "/about", fullPath: "/about" });
  if (plainNavigationFirst) await router.push("/contact");
  // setLocale() outside a navigation: the plugin records it in the cookie
  await i18n.setLocale("de");
  useCookie("comvi_locale").value = "de";
  // the named switch to English (useSwitchLocalePath("en") under as-needed)
  await router.push("/en/contact");
  for (let k = 0; k < 50; k++) await Promise.resolve();
  return [router.currentRoute.value.path, i18n.locale, cookie()];
}

it("setLocale(de), then the switch link to en: en is recorded", async () => {
  expect(await run(false)).toEqual(["/contact", "en", "en"]);
});

it("the same after one plain client navigation first", async () => {
  expect(await run(true)).toEqual(["/contact", "en", "en"]);
});
