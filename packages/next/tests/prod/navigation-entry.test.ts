// @vitest-environment node
/** Production (`__DEV__` false): the default-condition routed `<I18nProvider>` throws its code. */
import { describe, expect, it } from "vitest";
import { I18nProvider } from "../../src/navigation";

describe("the routed <I18nProvider> in a Client Component, production", () => {
  it("throws COMVI_ROUTED_PROVIDER_CLIENT", () => {
    expect(() => I18nProvider()).toThrow(new Error("[@comvi/next] COMVI_ROUTED_PROVIDER_CLIENT"));
  });
});
