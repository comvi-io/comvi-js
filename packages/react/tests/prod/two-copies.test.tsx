/**
 * The production arm of tests/two-copies.test.tsx: no diagnostic text ships, but two copies
 * of the binding still fail with an error that names the problem (a short code), not a
 * TypeError from reading an empty context.
 */
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { createI18n, useI18n } from "../../src";

/** A second instance of the binding module: what a second installed copy of the package is. */
const copy = (): Promise<typeof import("../../src/binding")> =>
  import("../../src/binding.ts?copy" as string);

const thrown = (node: ReactNode): unknown => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    renderToStaticMarkup(node);
  } catch (e) {
    return e;
  }
};

describe("production: two copies of the binding", () => {
  it("a hook of one copy under the provider of the other throws the two-copies code", async () => {
    const other = await copy();
    const i18n = createI18n({ locale: "en", messages: { en: { hi: "Hi" } } });
    const Probe = () => <p>{useI18n().t("hi") as string}</p>;
    const e = thrown(
      <other.I18nProvider i18n={i18n}>
        <Probe />
      </other.I18nProvider>,
    );
    expect(e).not.toBeInstanceOf(TypeError);
    expect((e as Error).message).toBe("E_COMVI_REACT_COPIES");
  });
});
