/**
 * 5.1: `redirect` of `createRedirect` takes a required `locale` of the routing's locales, an
 * href `<Link>` takes, and Next's own type argument; it returns `never`.
 */
import { createRedirect, defineRouting, type RedirectOptions } from "@comvi/next";

const routing = defineRouting({ locales: ["en", "de"], defaultLocale: "en" });
const { redirect } = createRedirect(routing);

export function ok(): never {
  redirect({ href: "/about", locale: "de" }, "replace");
  redirect({ href: { pathname: "/about", query: { x: "1" } }, locale: "en", forcePrefix: true });
  return redirect({ href: "/about", locale: "en" });
}

export function bad() {
  // @ts-expect-error -- `locale` is required: no implicit locale on the server
  redirect({ href: "/about" });
  // @ts-expect-error -- a locale outside the routing
  redirect({ href: "/about", locale: "fr" });
  // @ts-expect-error -- Next's type argument is "push" or "replace"
  redirect({ href: "/about", locale: "de" }, "permanent");
}

export const options: RedirectOptions<"en" | "de"> = { href: "/", locale: "en" };
