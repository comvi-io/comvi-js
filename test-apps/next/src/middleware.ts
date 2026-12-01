import { createMiddleware } from "@comvi/next/middleware";
import { routing } from "./i18n/routing";

// Lot D2 (5.9): the variant build redirects with 308 where the locale is the path's.
const status =
  process.env.NEXT_PUBLIC_COMVI_E2E_D2 === "1" ? { redirectStatusCode: 308 as const } : {};
const main = createMiddleware({ ...routing, ...status });
// Lot C1 fix round item 13: the one reselection of 5.3 runs only where detection reads the
// sources on an unprefixed path, so the page switched off in German (`/p/only`) is served with
// `redirectOn: "all"` (the rest of the app keeps the documented default).
const detecting = createMiddleware({
  ...routing,
  ...status,
  localeDetection: { redirectOn: "all" },
});

export default function middleware(request: Parameters<typeof main>[0]) {
  return /^\/(?:[a-z]{2}\/)?p\/(?:only|seulement)\/?$/.test(request.nextUrl.pathname)
    ? detecting(request)
    : main(request);
}

export const config = {
  matcher: [
    // The base path's root (`/base/` in the D2 variant): without this entry the middleware did
    // not run there (lot D2 probe, Next 15.5 with trailingSlash).
    "/",
    // A `pathnames` slug with a dot (`/de/p/liesmich.json`) would be skipped by the first entry:
    // the second lets the fixture's paths through (README, "Localized pathnames").
    "/:locale/p/:path*",
    "/((?!api|_next|_vercel|.*\\.(?:avif|bmp|css|csv|eot|gif|ico|jpeg|jpg|js|json|map|mjs|mp3|mp4|otf|pdf|png|svg|txt|ttf|wav|webm|webmanifest|webp|woff|woff2|xml|zip)$).*)",
  ],
};
