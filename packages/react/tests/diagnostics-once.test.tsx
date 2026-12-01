/**
 * Read diagnostics reach `onError` once per instance (core lot K1 D1–D2): a hydration and a
 * second identical payload (a navigation, `router.refresh()`) hand over slots the instance
 * already renders, so the handover's commit re-arms nothing and nothing is reported again.
 */
import { act, render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { createI18n, I18nHandover, I18nProvider, useI18n, type I18nError } from "../src";
import { settle } from "./helpers";

function Probe() {
  const { t } = useI18n();
  return (
    <p>
      {t("p") as string}|{t("gone") as string}
    </p>
  );
}

const payload = () => ({ default: { en: { p: "{x}", q: "Q" } } });

describe("diagnostics across a handover", () => {
  it("one report per problem after hydration and after a second identical payload", async () => {
    const errors: I18nError[] = [];
    const i18n = createI18n({ locale: "en", catalogs: payload(), onError: (e) => errors.push(e) });
    const tree = (catalogs: ReturnType<typeof payload>) => (
      <I18nProvider i18n={i18n}>
        <I18nHandover catalogs={catalogs}>
          <Probe />
        </I18nHandover>
      </I18nProvider>
    );
    const { rerender } = render(tree(payload()));
    await settle();
    const seen = () => errors.map((e) => `${e.code} ${e.key}`);
    expect(seen()).toEqual(["missing_param p", "missing_key gone"]);
    await act(async () => rerender(tree(payload())));
    await settle();
    expect(seen()).toEqual(["missing_param p", "missing_key gone"]);
  });
});
