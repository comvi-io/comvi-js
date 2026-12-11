import type { Metadata } from "next";
import { I18nProvider } from "@comvi/next/navigation";
import { getI18n } from "@/i18n/server";
import { BrowserOptions } from "@/i18n/client";
import { routing } from "@/i18n/routing";
import { NameProvider } from "./NameProvider";
import "./styles.css";

type Props = { params: Promise<{ locale: string }> };

/** Prerender one page per locale at build time. */
export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  // Metadata reads with a plain `getI18n({ locale })`, never with a binding.
  const { t } = await getI18n({ locale });
  return {
    // Your site's address (set NEXT_PUBLIC_SITE_URL when you deploy): the canonical and
    // hreflang links of every page are joined to it.
    metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
    title: { template: `%s · ${t("app.title")}`, default: t("app.title") },
  };
}

export default async function LocaleLayout({
  children,
  params,
}: Props & { children: React.ReactNode }) {
  const { locale } = await params;
  // A `[locale]` outside `routing.locales` is a 404, before any instance exists.
  // The binding makes `useI18n()` and `<T>` work in the Server Components of this
  // layout; every page binds too, because Next renders a page without its layout
  // on a client navigation.
  const { i18n, dir } = await getI18n.bindServerHooks({ locale });

  return (
    // `rtl` for Arabic.
    <html lang={locale} dir={dir}>
      <body>
        {/* Hands this request's catalogs to the Client Components as data, so they
            render translated on the first paint and the browser fetches nothing. */}
        <BrowserOptions>
          <I18nProvider i18n={i18n} routing={routing}>
            <NameProvider>{children}</NameProvider>
          </I18nProvider>
        </BrowserOptions>
      </body>
    </html>
  );
}
