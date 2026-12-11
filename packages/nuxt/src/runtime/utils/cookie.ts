import { useCookie, useNuxtApp, useRequestHeaders } from "#app";
import type { Ref } from "vue";
import { routing as baked } from "#build/comvi.routing";

const KEY = "_comviLocaleCookie";

/**
 * The locale cookie: ONE ref per app (per request on the server), created by the plugin
 * and read and written through it only — by the server's resolution, the route
 * middleware and a locale change of the instance (`<NuxtLinkLocale locale>` writes nothing:
 * its switch is recorded when it lands). `null` with `localeCookie: false`. One ref, so Nuxt writes the response's `Set-Cookie` once and
 * every reader in the browser sees a write at once.
 */
export function useLocaleCookie(): Ref<string | null | undefined> | null {
  const nuxtApp = useNuxtApp() as unknown as Record<string, Ref<string | null | undefined> | null>;
  if (KEY in nuxtApp) return nuxtApp[KEY]!;
  const config = baked.localeCookie;
  return (nuxtApp[KEY] = config
    ? useCookie<string>(config.name, {
        maxAge: config.maxAge,
        path: "/",
        sameSite: config.sameSite,
        domain: config.domain,
        // Secure in production, off in development so localhost HTTP works, except for
        // SameSite=None, which a browser drops without Secure.
        secure: config.secure && (!import.meta.dev || config.sameSite === "none"),
      })
    : null);
}

/**
 * On the server: whether this request is a page the browser LOADS (`Sec-Fetch-Dest`
 * absent, as from a non-browser client, or `document`). Only such a request records the
 * locale cookie: a fetch of a page without a navigation changes no
 * language. The same rule as `@comvi/next`'s middleware.
 */
export function isDocumentRequest(): boolean {
  const dest = useRequestHeaders(["sec-fetch-dest"])["sec-fetch-dest"];
  return !dest || dest === "document";
}
