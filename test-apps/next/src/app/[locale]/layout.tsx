import type { Metadata } from "next";
import type { ReactNode } from "react";
import { getI18n } from "@/i18n/server";
import { I18nProvider } from "@comvi/next/navigation";
import { CanonicalPath, MapCookieRule } from "@comvi/next/navigation/extras";
import { ClientOptions } from "@/i18n/client";
import { routing } from "@/i18n/routing";
import { Navigation } from "./Navigation";
import { RoutingProbe } from "./p/RoutingProbe";

// The site address, once: every page's `alternates` paths resolve against it.
// The D2 variant build has a `basePath`: Next joins `metadataBase`'s pathname, Comvi adds none.
export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_COMVI_E2E_D2 === "1"
      ? "https://example.com/base"
      : "https://example.com",
  ),
};

export default async function LocaleLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  // An unsupported locale is notFound() inside, before any instance exists.
  const { i18n, dir } = await getI18n.bindServerHooks({ locale });
  return (
    <html lang={locale} dir={dir}>
      <body>
        <ClientOptions>
          <I18nProvider i18n={i18n} routing={routing}>
            {/* O10: the opt-in browser behaviours, so the smoke stands keep covering them. */}
            <MapCookieRule />
            <CanonicalPath />
            <Navigation />
            {/* the map only: a routing with `use` holds functions (lot D1 variant), which a
                Client Component cannot receive */}
            <RoutingProbe routing={{ pathnames: routing.pathnames }} />
            <main>{children}</main>
          </I18nProvider>
        </ClientOptions>
      </body>
    </html>
  );
}
