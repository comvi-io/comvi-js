/**
 * The BUILT binding in production (`esm-env` DEV false) on the BUILT development build of the
 * core: the reverse of `dev-binding-prod-core.node.test.ts`. Turbo builds before test; a missing
 * dist fails here.
 */
import { describe, expect, it, vi } from "vitest";

// Every core entry the binding imports resolves to the development build.
const { dev } = vi.hoisted(() => ({
  dev: async (entry: string) => {
    const { pathToFileURL } = await import("node:url");
    return import(
      /* @vite-ignore */ pathToFileURL(`${__dirname}/../../../core/dist/${entry}.dev.js`).href
    );
  },
}));
vi.mock("esm-env", () => ({ DEV: false, BROWSER: false, NODE: true }));
vi.mock("@comvi/core", () => dev("comvi-core"));
vi.mock("@comvi/core/internal", () => dev("comvi-core-internal"));

describe("the production binding on the development core", () => {
  it("applyHandover() replaces a slot whole", async () => {
    const { createI18n } = await import("@comvi/core");
    // Built output: its path is not type-checked (dist may not exist while the types are checked).
    const built = "../../dist/handover.js";
    const { applyHandover } = (await import(
      /* @vite-ignore */ built
    )) as typeof import("../../src/handover");
    const i18n = createI18n({ locale: "en", messages: { en: { a: "A", b: "B" } }, onError() {} });
    applyHandover(i18n, { default: { en: { a: "A2" } } });
    expect([i18n.t("a"), i18n.t("b")]).toEqual(["A2", "b"]);
  });
});
