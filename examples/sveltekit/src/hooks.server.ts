import type { Handle } from "@sveltejs/kit/hooks";
import { negotiate } from "@comvi/svelte";
import { fallbackLocale, localePath, locales } from "./lib/locales";

export const handle: Handle = ({ event, resolve }) => {
  if (event.url.pathname === "/" && !event.isDataRequest) {
    const picked = event.cookies.get("comvi_locale");
    const accepted = (event.request.headers.get("accept-language") ?? "")
      .split(",")
      .map((entry) => entry.split(";")[0].trim());
    const locale = negotiate(picked ? [picked, ...accepted] : accepted, locales, fallbackLocale);
    if (locale !== fallbackLocale) {
      return new Response(null, { status: 307, headers: { location: localePath(locale, "/") } });
    }
  }
  return resolve(event, {
    // The root layout's load has created this request's i18n instance by now.
    transformPageChunk: ({ html }) =>
      html
        .replace("%lang%", event.locals.i18n?.locale ?? fallbackLocale)
        .replace("%dir%", event.locals.i18n?.dir ?? "ltr"),
  });
};
