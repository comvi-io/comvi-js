import { alternateLinks } from "@comvi/next/middleware";
import { routing } from "./routing-d1";

/**
 * Lot D1, the variant builds' middleware: the `Link` header (with domains on each locale's
 * home; without, on the configured origin), and with domains a second middleware with
 * `trustForwardedHost: true` for the requests that ask for it (`x-e2e-trust: 1`).
 */
const D1 =
  process.env.NEXT_PUBLIC_COMVI_E2E_D1 === "1" || process.env.NEXT_PUBLIC_COMVI_E2E_D1M === "1";
export const extra = {
  use: [
    ...(routing.use ?? []),
    D1 ? alternateLinks() : alternateLinks({ origin: "https://example.com" }),
  ],
};
export const trust = D1;
