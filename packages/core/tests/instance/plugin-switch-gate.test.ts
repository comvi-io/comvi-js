/**
 * `core(i18n).g`, the mark a binding's first-paint gate reads: `1` while a switch a plugin's
 * `setup` started still has loads in flight from the creation, `0` once they settle — landed,
 * failed, aborted, or the instance destroyed.
 */
import { describe, expect, it } from "vitest";
import { createI18n, type Plugin } from "../../src/instance";
import { core } from "../../src/internal";
import { flush, manualLoader } from "./helpers";

/** A plugin that switches the locale in its `setup`, as `detect()` does. */
const switchTo = (l: string): Plugin => ({ name: "switch", setup: (i) => void i.setLocale(l) });

describe("the plugin-switch mark of the binding seam", () => {
  it("destroy() before the loads settle clears it and publishes nothing", async () => {
    const l = manualLoader();
    const i18n = createI18n({
      locale: "en",
      fallbackLocale: "en",
      loader: l.load,
      plugins: [switchTo("uk")],
    });
    let calls = 0;
    i18n.on(() => calls++);
    expect(core(i18n).g).toBe(1);
    i18n.destroy();
    await flush();
    expect(core(i18n).g).toBe(0);
    expect(calls).toBe(0);
  });
});
