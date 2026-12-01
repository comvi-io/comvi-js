// Framework size fixture: `next-middleware-edge.ts` with the routing contract's plugins on (lot
// D1, 5.4 and 5.9): the routing's `domains` data with `use: [domains]`, and the middleware's own
// `alternateLinks()`. What an app that uses them ships to the Edge; the default row is what an
// app that does not pays.
import { defineRouting, domains } from "@comvi/next";
import { alternateLinks, createMiddleware } from "@comvi/next/middleware";

const routing = defineRouting({
  locales: ["en", "de"],
  defaultLocale: "en",
  pathnames: { "/about": { de: "/ueber-uns" }, "/blog/[slug]": { de: "/artikel/[slug]" } },
  domains: [
    { domain: "example.com", defaultLocale: "en", locales: ["en"] },
    { domain: "example.de", defaultLocale: "de", locales: ["de"] },
  ],
  use: [domains],
});

console.log(createMiddleware({ ...routing, use: [...(routing.use ?? []), alternateLinks()] }));
