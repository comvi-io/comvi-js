// Framework size fixture: the Next middleware graph an app's `middleware.ts` ships to the
// Edge runtime, in the documented setup (lot B-Next fix S2): the app's routing module calls
// `defineRouting` from the `@comvi/next` root, which Next's middleware layer resolves under
// `react-server` (the server `defineRouting`, whose build-time check is bundled but never
// runs at production runtime), with a `pathnames` map that has a parameter, and passes it to
// `createMiddleware` from `@comvi/next/middleware`. Nothing under `src/server/`.
import { defineRouting } from "@comvi/next";
import { createMiddleware } from "@comvi/next/middleware";

const routing = defineRouting({
  locales: ["en", "de"],
  defaultLocale: "en",
  pathnames: { "/about": { de: "/ueber-uns" }, "/blog/[slug]": { de: "/artikel/[slug]" } },
});

console.log(createMiddleware(routing));
