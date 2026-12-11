/**
 * Lot D2 fix round S3: `redirect`'s second argument takes `"push"` and `"replace"` against
 * Next 15's types too, where Next declares `enum RedirectType` (Next 16: a string union), and
 * Next's own value. Compiled against the BUILT declarations with `next` mapped to 15.5.29.
 */
import { RedirectType } from "next/navigation";
import { createRedirect, defineRouting } from "@comvi/next";

const routing = defineRouting({ locales: ["en", "de"], defaultLocale: "en" });
const { redirect } = createRedirect(routing);

export const replace = (): never => redirect({ href: "/about", locale: "de" }, "replace");
export const push = (): never => redirect({ href: "/about", locale: "de" }, "push");
export const own = (): never => redirect({ href: "/about", locale: "de" }, RedirectType.replace);
// @ts-expect-error -- not a redirect type
export const bad = (): never => redirect({ href: "/about", locale: "de" }, "permanent");
