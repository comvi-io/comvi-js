/**
 * A dev server that processes this binding but leaves `@comvi/core` to Node loads the core's
 * production build next to the binding in development: the core's reports and checks are then
 * off on the server. The binding says so, once, and names the config that fixes it.
 */
import { render } from "svelte/server";
import { describe, expect, it, vi } from "vitest";
import { core } from "../../core/src/internal";
import { createI18n } from "../src";
import ConsumerApp from "./fixtures/ConsumerApp.svelte";

const i18n = (production: boolean) => {
  const i = createI18n({ locale: "en", timeZone: "UTC", messages: { en: { hi: "Hello" } } });
  // The production core defines no `p` (the development tracking of idle reads).
  if (production) delete (core(i) as { p?: unknown }).p;
  return i;
};

describe("server render on the production core, binding in development", () => {
  // One ordered case: the binding warns once per process (a module-level flag), so a check on
  // the development core after a production-core render would pass whatever it rendered.
  it("the development core: no warning; the production core: one, naming the vite.config line", () => {
    const warn = vi.spyOn(console, "warn");
    const said = () => warn.mock.calls.filter(([m]) => String(m).includes("production build"));
    // `body` is rendered when read.
    expect(render(ConsumerApp, { props: { i18n: i18n(false) } }).body).toContain("Hello");
    expect(said()).toEqual([]);

    expect(render(ConsumerApp, { props: { i18n: i18n(true) } }).body).toContain("Hello");
    expect(render(ConsumerApp, { props: { i18n: i18n(true) } }).body).toContain("Hello");
    expect(said()).toEqual([
      [
        "[@comvi/svelte] the dev server loaded the production build of @comvi/core, so missing_key, load_failed and the other development reports and checks are off on the server: add `ssr: { noExternal: [/^@comvi\\//] }` to vite.config, or on Vite 6 or later the comviTypes() plugin of @comvi/vite-plugin",
      ],
    ]);
  });
});
