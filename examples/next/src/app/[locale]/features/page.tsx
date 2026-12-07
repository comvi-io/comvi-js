import type { Metadata } from "next";
import { getAlternates } from "@comvi/next";
import { Link } from "@comvi/next/navigation";
import { getI18n } from "@/i18n/server";
import { routing } from "@/i18n/routing";
import { FeatureCards } from "../FeatureCards";
import { Footer } from "../Footer";
import { Header } from "../Header";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const { t } = await getI18n({ locale });
  return {
    title: t("page.features.title"),
    description: t("demo.intro"),
    alternates: getAlternates(routing, { locale, href: "/features" }),
  };
}

export default async function FeaturesPage({ params }: Props) {
  const { locale } = await params;
  // After this, `Header` and `Footer` read with `useI18n()` though they are Server Components.
  const { t } = await getI18n.bindServerHooks({ locale });

  return (
    <main>
      <Header />
      <p className="note">
        <Link data-testid="nav-start" href="/">
          {t("demo.start.back")}
        </Link>
      </p>
      {/* Client Components, and still rendered on the server: the layout's
          provider handed this locale's catalogs over, so the first HTML is
          already translated. */}
      <FeatureCards />
      <Footer />
    </main>
  );
}
