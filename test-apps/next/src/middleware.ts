import { createMiddleware } from "@comvi/next/middleware";
import { routing } from "./i18n/routing";

export default createMiddleware(routing);

export const config = {
  matcher: [
    // A `pathnames` slug with a dot (`/de/p/liesmich.json`) would be skipped by the first entry:
    // the second lets the fixture's paths through (README, "Localized pathnames").
    "/:locale/p/:path*",
    "/((?!api|_next|_vercel|.*\\.(?:avif|bmp|css|csv|eot|gif|ico|jpeg|jpg|js|json|map|mjs|mp3|mp4|otf|pdf|png|svg|txt|ttf|wav|webm|webmanifest|webp|woff|woff2|xml|zip)$).*)",
  ],
};
