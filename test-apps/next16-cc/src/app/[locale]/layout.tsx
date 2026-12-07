import { Suspense } from "react";
import { I18nProvider, Link } from "@comvi/next/navigation";
import { CanonicalPath, MapCookieRule } from "@comvi/next/navigation/extras";
import { getI18n } from "@/i18n/server";
import { ClientOptions } from "@/i18n/client";
import { Switcher } from "./Switcher";
import { Hydrated } from "./Hydrated";
import { routing } from "@/i18n/routing";

// Cache Components prerenders every `[locale]` it is told about.
export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export default async function Layout(props: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await props.params;
  const { i18n, dir } = await getI18n.bindServerHooks({ locale });
  return (
    <html lang={locale} dir={dir}>
      <body>
        <ClientOptions>
          <I18nProvider i18n={i18n} routing={routing}>
            {/* O10: the opt-in browser behaviours, so the smoke stands keep covering them. */}
            <MapCookieRule />
            <Hydrated />
            <CanonicalPath />
            <Link href="/">Home</Link> <Link href="/sc">SC</Link>{" "}
            <Link href="/sc" locale="uk">
              uk SC
            </Link>
            <Suspense>
              <Switcher />
            </Suspense>
            {props.children}
          </I18nProvider>
        </ClientOptions>
      </body>
    </html>
  );
}
