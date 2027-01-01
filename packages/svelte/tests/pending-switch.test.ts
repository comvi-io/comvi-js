/**
 * `useI18n("shop")` in the browser while the switch a plugin started is pending: the fallback's
 * catalog failed and the target's is in, but another namespace of the switch still loads. The text
 * comes with the switch, so the placeholder stays; keys never show.
 */
import { expect, it } from "vitest";
import Probe from "./fixtures/Probe.svelte";
import { make, manualLoader, mountWith } from "./helpers";

it("the target's catalog lands before the rest of the switch → loading, then the target's text", async () => {
  const l = manualLoader();
  const { i18n } = make({
    locale: "en",
    fallbackLocale: "en",
    loader: l.load,
    plugins: [{ name: "switch", setup: (i) => void i.setLocale("fr") }],
  });
  const page = mountWith(i18n, Probe, { ns: "shop" });

  await l.fail("en:shop");
  await l.answer("en:default");
  await l.answer("fr:shop", { title: "Boutique" });
  const pending = page.text();
  await l.answer("fr:default");

  expect(pending).toBe("loading");
  expect(page.text()).toBe("Boutique");
  page.unmount();
});
