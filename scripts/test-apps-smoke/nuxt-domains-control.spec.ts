import { D1_TEXT, builtText, expect, test } from "./nuxt-variant.helpers";

/**
 * Lot D1 (5.4): the domains stand with `trustForwardedHost` (its HTTP checks are in run.mjs).
 * The build carries the domains code (the control of the zero-bytes check).
 */
test("D1 (5.12): the domains code is in the client and server build", () => {
  const dir = process.env.E2E_APP_DIR!;
  expect(builtText(dir, "client")).toContain(D1_TEXT.hosts);
  expect(builtText(dir, "server")).toContain(D1_TEXT.links);
});
