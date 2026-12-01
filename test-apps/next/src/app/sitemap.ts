import type { MetadataRoute } from "next";
import { createGetPathname, createRedirect } from "@comvi/next";
import { routing } from "../i18n/routing";

const getPathname = createGetPathname(routing);
const { redirect } = createRedirect(routing);

/** Lot D2 fix round B1: the root's server build, `createRedirect` included, in a metadata route. */
export default function sitemap(): MetadataRoute.Sitemap {
  if (process.env.COMVI_E2E_SITEMAP_REDIRECT === "1") redirect({ href: "/", locale: "en" });
  return routing.locales.map((locale) => ({
    url: `https://example.com${getPathname({ locale, href: "/p/about" })}`,
  }));
}
