import { createRedirect } from "@comvi/next";
// Through the alias, so the lot D1 variant builds redirect with their routing.
import { routing } from "@/i18n/routing";

/** Lot D2 C (5.1): Next's server `redirect` to localized URLs. Server code only. */
export const { redirect } = createRedirect(routing);
