/**
 * An app whose catalogs have no `default` (`comvi.namespaces: ["common"]`): the routing
 * composables and `<NuxtLinkLocale>` read the locale on screen and hold no namespace, so the
 * loader is never asked for `default`.
 */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createApp, defineComponent, h, type App } from "vue";
import type { Loader } from "@comvi/core";
import type { VueI18n } from "@comvi/vue";
import * as nuxtAppMocks from "./mocks/nuxt-app";
import { resetMocks, setMockI18n, setMockRoute } from "./mocks/nuxt-app";
import { setComviOptions } from "./mocks/comvi-options";
import { useLocalePath } from "../src/runtime/composables/useLocalePath";
import { useSwitchLocalePath } from "../src/runtime/composables/useSwitchLocalePath";
import { useLocaleHead } from "../src/runtime/composables/useLocaleHead";
import NuxtLinkLocale from "../src/runtime/components/NuxtLinkLocale";

vi.unmock("../src/runtime/utils/locale");

let app: App | undefined;

beforeEach(() => {
  resetMocks();
  nuxtAppMocks.mockRuntimeConfig.public.comvi.locales = ["en", "de"];
  setMockRoute({ path: "/about", fullPath: "/about" });
  vi.spyOn(nuxtAppMocks, "useHead").mockImplementation((input: unknown) => input as never);
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  document.body.innerHTML = "";
});

it("useLocalePath, useSwitchLocalePath, useLocaleHead and <NuxtLinkLocale> load no `default`", async () => {
  const calls: string[] = [];
  const errors: string[] = [];
  const loader: Loader = async (locale, ns) => {
    calls.push(`${locale}:${ns}`);
    if (ns !== "common") throw new Error(`${locale}:${ns}`);
    return { title: "Title" };
  };
  setComviOptions({ namespaces: ["common"] }, () => ({
    loader,
    onError: (error: { code: string }) => void errors.push(error.code),
  }));

  const Page = defineComponent({
    setup() {
      const path = useLocalePath()("/contact", "de");
      const other = useSwitchLocalePath()("de");
      useLocaleHead({ addAlternateLinks: false });
      return () => [
        h("p", path),
        h("p", other),
        h(NuxtLinkLocale, { to: "/contact", locale: "de" }, () => "Kontakt"),
      ];
    },
  });

  const host = document.createElement("div");
  document.body.appendChild(host);
  app = createApp(Page);
  const nuxtApp = Object.assign(nuxtAppMocks.useNuxtApp(), {
    vueApp: app,
    payload: {},
    hook: vi.fn(),
  });
  const plugin = (await import("../src/runtime/plugin")).default;
  const { provide } = (await plugin.setup(nuxtApp as never)) as { provide: { i18n: VueI18n } };
  setMockI18n(provide.i18n);
  app.mount(host);
  await provide.i18n.ready;
  await new Promise((resolve) => setTimeout(resolve, 0));

  expect(host.textContent).toContain("/de/contact");
  expect(calls).toEqual(["en:common"]);
  expect(errors).toEqual([]);
});
