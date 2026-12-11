import type { Metadata } from "next";
import { getAlternates, I18nProvider } from "@comvi/next";
import { Link } from "@comvi/next/navigation";
import { getI18n } from "@/i18n/server";
import { routing } from "@/i18n/routing";
import { Footer } from "../Footer";
import { Header } from "../Header";
import { Namespaces } from "../cards/Namespaces";
import { Account } from "./Account";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const { t } = await getI18n({ locale });
  return {
    title: t("nav.about"),
    description: t("about.body"),
    alternates: getAlternates(routing, { locale, href: "/about" }),
  };
}

/**
 * The second page, with a namespace of its own. The binding loads `account` for
 * the locale and its fallback chain; the page hands the instance to its Client
 * Components with a provider of its own, so a page outside this route never
 * receives the `account` catalog. Same locale as the layout, so that provider
 * joins the layout's browser instance and its options.
 */
export default async function AboutPage({ params }: Props) {
  const { locale } = await params;
  const { t, i18n } = await getI18n.bindServerHooks({ locale, ns: ["default", "account"] });

  return (
    <main>
      <Header />
      <section className="card">
        <h2 className="eyebrow">{t("demo.navigation.title")}</h2>
        <p className="widget" data-testid="about-body">
          {t("about.body")}
        </p>
        {/* One `account` row rendered here on the server, two in a Client Component. */}
        <p className="widget" data-testid="account-devices">
          {t("profile.devices", { ns: "account", count: 3 })}
        </p>
        <I18nProvider i18n={i18n}>
          <Account />
        </I18nProvider>
        <p className="widget">
          <Link data-testid="nav-home" href="/features">
            {t("nav.home")}
          </Link>
        </p>
      </section>
      <section className="card">
        <h2 className="eyebrow">{t("demo.lazy.title")}</h2>
        <p className="body">{t("demo.lazy.body")}</p>
        <div className="network">
          <Namespaces />
        </div>
      </section>
      <Footer />
    </main>
  );
}
