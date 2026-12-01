import type { Metadata } from "next";
import type { ReactNode } from "react";
import { getI18n } from "@/i18n/server";
import { I18nProvider } from "@comvi/next";
import { ClientOptions } from "@/i18n/client";
import { routing } from "@/i18n/routing";
import { Navigation } from "./Navigation";
import { RoutingProbe } from "./p/RoutingProbe";

// The site address, once: every page's `alternates` paths resolve against it.
export const metadata: Metadata = { metadataBase: new URL("https://example.com") };

export default async function LocaleLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  // An unsupported locale is notFound() inside, before any instance exists.
  const { i18n, dir } = await getI18n({ locale });
  return (
    <html lang={locale} dir={dir}>
      <body>
        <ClientOptions>
          <I18nProvider i18n={i18n} routing={routing}>
            <Navigation />
            <RoutingProbe routing={routing} />
            <main>{children}</main>
          </I18nProvider>
        </ClientOptions>
      </body>
    </html>
  );
}
