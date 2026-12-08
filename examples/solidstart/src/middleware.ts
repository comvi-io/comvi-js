import { createMiddleware } from "@solidjs/start/middleware";
import { negotiate } from "@comvi/solid";
import { fallbackLocale, localePath, locales } from "~/lib/i18n";

export default createMiddleware([
  (event, next) => {
    if (event.url.pathname !== "/") return next();
    const picked = /(?:^|;\s*)comvi_locale=([^;]+)/.exec(
      event.req.headers.get("cookie") ?? "",
    )?.[1];
    const accepted = (event.req.headers.get("accept-language") ?? "")
      .split(",")
      .map((entry) => entry.split(";")[0].trim());
    const locale = negotiate(picked ? [picked, ...accepted] : accepted, locales, fallbackLocale);
    if (locale === fallbackLocale) return next();
    return new Response(null, { status: 307, headers: { location: localePath(locale, "/") } });
  },
]);
