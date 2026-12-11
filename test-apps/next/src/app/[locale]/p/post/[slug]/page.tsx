import type { Metadata } from "next";
import { getAlternates } from "@comvi/next";
import { Link } from "@comvi/next/navigation";
import { LocaleParams } from "@comvi/next/navigation/extras";
import { routing } from "@/i18n/routing";
import { PathPage } from "../../PathPage";
import { PostSwitcher } from "./PostSwitcher";

/** A post whose slug is translated: the same article under a slug per locale. */
const ARTICLES = [
  { en: "hello", de: "hallo", fr: "bonjour" },
  { en: "world", de: "welt", fr: "monde" },
];
const KEY = "/p/post/[slug]";

/** The article's slug in every locale (the English one where it has none). */
function slugs(locale: string, slug: string) {
  const article = ARTICLES.find((a) => a[locale as keyof typeof a] === slug);
  const of = (l: string) => (article && (article[l as keyof typeof article] ?? article.en)) || slug;
  return Object.fromEntries(routing.locales.map((l) => [l, { slug: of(l) }]));
}

type Params = Promise<{ locale: string; slug: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, slug } = await params;
  const value = slugs(locale, decodeURIComponent(slug));
  return {
    alternates: getAlternates(routing, {
      locale,
      href: { pathname: KEY, params: { slug: decodeURIComponent(slug) } },
      params: value,
    }),
  };
}

export default async function Page({ params }: { params: Params }) {
  const { locale, slug } = await params;
  return (
    <>
      <PathPage page={KEY} params={params} />
      <LocaleParams value={slugs(locale, decodeURIComponent(slug))} />
      <PostSwitcher />
      {/* Fix round item 5: a client navigation to another post (the values must follow). */}
      <Link
        href={{ pathname: KEY, params: { slug: slug === "world" ? "hello" : "world" } }}
        data-testid="go-other-post"
      >
        other post
      </Link>
    </>
  );
}
