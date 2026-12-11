import type { Metadata } from "next";
import { headers } from "next/headers";
import { getAlternates } from "@comvi/next";
import { routing } from "@/i18n/routing";

// Per request: the page shows whether the middleware gave it a locale (it must not).
export const dynamic = "force-dynamic";

// A page outside i18n has no alternates: `{}`, so no canonical and no hreflang.
export const metadata: Metadata = {
  alternates: getAlternates(routing, { locale: "en", href: "/outside" }),
};

export default async function OutsidePage() {
  const locale = (await headers()).get("x-comvi-locale") ?? "none";
  return (
    <p data-testid="outside-page" data-locale-header={locale}>
      outside i18n
    </p>
  );
}
