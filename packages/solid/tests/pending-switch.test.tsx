/**
 * `useI18n("shop")` in the browser while the switch a plugin started is pending: the fallback's
 * catalog failed and the target's is in, but another namespace of the switch still loads. The text
 * comes with the switch, so the placeholder stays; keys never show.
 */
import { render } from "@solidjs/testing-library";
import { expect, it } from "vitest";
import { I18nProvider, useI18n } from "../src";
import { make, manualLoader } from "./helpers";

const Shop = () => {
  const r = useI18n("shop");
  return <p>{r.isLoading() ? "Loading…" : (r.t("title") as string)}</p>;
};

it("the target's catalog lands before the rest of the switch → loading, then the target's text", async () => {
  const l = manualLoader();
  const { i18n } = make({
    locale: "en",
    fallbackLocale: "en",
    loader: l.load,
    plugins: [{ name: "switch", setup: (i) => void i.setLocale("fr") }],
  });
  const { container } = render(() => (
    <I18nProvider i18n={i18n}>
      <Shop />
    </I18nProvider>
  ));

  await l.fail("en:shop");
  await l.answer("en:default");
  await l.answer("fr:shop", { title: "Boutique" });
  const pending = container.textContent;
  await l.answer("fr:default");

  expect(pending).toBe("Loading…");
  expect(container.textContent).toBe("Boutique");
});
