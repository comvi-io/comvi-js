import type { Handle } from "@sveltejs/kit/hooks";
import { negotiate } from "@comvi/svelte";
import { fallbackLocale, localePath, locales } from "./lib/locales";

// The answer for `/` depends on the cookie and the browser's languages.
const vary = "Cookie, Accept-Language";

export const handle: Handle = async ({ event, resolve }) => {
  const home = event.url.pathname === "/" && !event.isDataRequest;
  // A link on this site, such as the switcher's `en` opened in a new tab, goes where it points.
  if (home && event.request.headers.get("sec-fetch-site") !== "same-origin") {
    const picked = event.cookies.get("comvi_locale");
    const accepted = (event.request.headers.get("accept-language") ?? "")
      .split(",")
      .map((entry) => entry.split(";")[0].trim());
    const locale = negotiate(picked ? [picked, ...accepted] : accepted, locales, fallbackLocale);
    if (locale !== fallbackLocale) {
      return new Response(null, {
        status: 307,
        headers: { location: localePath(locale, "/"), vary },
      });
    }
  }
  const response = await resolve(event, {
    // The root layout's load has created this request's i18n instance by now.
    transformPageChunk: ({ html }) =>
      html
        .replace("%lang%", event.locals.i18n?.locale ?? fallbackLocale)
        .replace("%dir%", event.locals.i18n?.dir ?? "ltr"),
  });
  if (home) response.headers.set("vary", vary);
  return response;
};
