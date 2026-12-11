import { redirect as nextRedirect } from "next/navigation";
import { redirect } from "../../../i18n/navigation";

/**
 * Lot D2 C: `createRedirect` in a Route Handler (`/api` is outside the middleware). `?plain`
 * is Next's own `redirect` with the same URL, for the probe of what Next adds there.
 */
export function GET(request: Request): never {
  if (new URL(request.url).searchParams.has("plain")) return nextRedirect("/de/p/ueber-uns");
  return redirect({ href: "/p/about", locale: "de" });
}
