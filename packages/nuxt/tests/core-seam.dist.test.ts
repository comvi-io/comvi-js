// @vitest-environment node
import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * The plugin and the route middleware read `core(i18n).z` (the promise of the latest
 * `setLocale()` call). An app may pair the module with the core's production build or its
 * development build (the `development` condition): the member exists in both. Turbo builds
 * before test; a missing dist fails here.
 */
const dist = path.resolve(__dirname, "../../core/dist");
const load = (entry: string) => import(/* @vite-ignore */ pathToFileURL(`${dist}/${entry}`).href);

describe.each([
  ["production", ""],
  ["development", ".dev"],
])("the core's %s build", (_, suffix) => {
  it("keeps the latest setLocale() call's promise on the seam", async () => {
    const { createI18n } = await load(`comvi-core${suffix}.js`);
    const { core } = await load(`comvi-core-internal${suffix}.js`);
    const i18n = createI18n({ locale: "en", messages: { en: {}, de: {} } });
    expect(core(i18n).z).toBeInstanceOf(Promise);
    const call = i18n.setLocale("de");
    expect(core(i18n).z).toBe(call);
    await call;
    expect(i18n.locale).toBe("de");
  });
});
