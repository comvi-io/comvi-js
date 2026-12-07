import type { Metadata } from "next";
import { getAlternates } from "@comvi/next";
import { Link } from "@comvi/next/navigation";
import { getI18n } from "@/i18n/server";
import { routing } from "@/i18n/routing";
import { LocaleSwitcher } from "./LocaleSwitcher";
import { StartGreeting } from "./StartGreeting";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const { t } = await getI18n({ locale });
  return {
    title: { absolute: t("app.title") },
    description: t("demo.start.intro"),
    // The canonical URL in this locale, and one hreflang link per locale.
    alternates: getAlternates(routing, { locale, href: "/" }),
  };
}

/** The whole integration on one screen: a title, a switcher, one translated line. */
export default async function StartPage({ params }: Props) {
  const { locale } = await params;
  // Binds this request's locale and returns a `t` bound to it.
  const { t } = await getI18n.bindServerHooks({ locale });

  return (
    <main>
      <header>
        <h1>{t("app.title")}</h1>
        <LocaleSwitcher />
      </header>
      <p className="intro">{t("demo.start.intro")}</p>
      <StartGreeting />
      <p>
        <Link className="cta" data-testid="nav-features" href="/features">
          {t("demo.start.cta")}
        </Link>
      </p>
    </main>
  );
}
