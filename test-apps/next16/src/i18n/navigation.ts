import { createRedirect } from "@comvi/next";
import { routing } from "./routing";

/** Lot D2 C (5.1): Next's server `redirect` to localized URLs. Server code only. */
export const { redirect } = createRedirect(routing);
