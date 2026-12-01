import { defineRouting, domains } from "@comvi/next";
import { options, routing as main } from "./routing";

export { options };

/**
 * Lot D1: the routing of the variant builds, which next.config aliases `@/i18n/routing` to (the
 * main build never imports this module, so it ships no domains code; the smoke checks its
 * chunks). `D1`: two hosts on one port, `a.localhost` (en; uk with the custom prefix `/ua`, ar,
 * es) and `b.localhost` (de; fr), with a small map (the domain defaults en and de share one
 * unprefixed route table). Every locale has one domain there, so pages stay static; `D1M` lists
 * de on a.localhost too, so the provider reads the request's domain. `D1P`: the main routing
 * under `prefix_and_default`.
 */
const D1M = process.env.NEXT_PUBLIC_COMVI_E2E_D1M === "1";
const D1 = process.env.NEXT_PUBLIC_COMVI_E2E_D1 === "1" || D1M;
const port = process.env.NEXT_PUBLIC_COMVI_E2E_D1_PORT;

export const routing = D1
  ? defineRouting({
      locales: main.locales,
      defaultLocale: main.defaultLocale,
      localePrefixes: { uk: "/ua" },
      domains: [
        {
          domain: `a.localhost:${port}`,
          defaultLocale: "en",
          locales: D1M ? ["en", "uk", "ar", "es", "de"] : ["en", "uk", "ar", "es"],
        },
        { domain: `b.localhost:${port}`, defaultLocale: "de", locales: ["de", "fr"] },
      ],
      use: [domains()],
      pathnames: {
        "/p/about": { de: "/p/ueber-uns" },
        "/p/blog/[slug]": { de: "/p/artikel/[slug]" },
        "/p/post/[slug]": { de: "/p/beitrag/[slug]" },
        "/outside": false,
      },
    })
  : defineRouting({
      locales: main.locales,
      defaultLocale: main.defaultLocale,
      localePrefix: "prefix_and_default",
      pathnames: main.pathnames,
    });
