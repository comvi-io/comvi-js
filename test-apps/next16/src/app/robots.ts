import type { MetadataRoute } from "next";
import { getI18n } from "../i18n/server";

/** Lot D2 fix round B1: `createGetI18n` in a metadata route (the Route Handler layer). */
export default async function robots(): Promise<MetadataRoute.Robots> {
  const { t } = await getI18n({ locale: "de" });
  return {
    rules: { userAgent: "*", allow: "/" },
    sitemap: `https://example.com/sitemap.xml?home=${encodeURIComponent(t("nav.home"))}`,
  };
}
