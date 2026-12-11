import { LocaleParams } from "@comvi/next/navigation/extras";
import { routing } from "@/i18n/routing";
import { PathPage } from "../../PathPage";
import { PostSwitcher } from "../../post/[slug]/PostSwitcher";

/** A story without a German URL whose slug is translated per locale (`<LocaleParams>`). */
const STORIES = [{ en: "hello", fr: "bonjour", uk: "pryvit" }];
const KEY = "/p/story/[slug]";

function slugs(locale: string, slug: string) {
  const story = STORIES.find((s) => s[locale as keyof typeof s] === slug);
  const of = (l: string) => (story && (story[l as keyof typeof story] ?? story.en)) || slug;
  return Object.fromEntries(
    routing.locales.filter((l) => l !== "de").map((l) => [l, { slug: of(l) }]),
  );
}

type Params = Promise<{ locale: string; slug: string }>;

export default async function Page({ params }: { params: Params }) {
  const { locale, slug } = await params;
  return (
    <>
      <PathPage page={KEY} params={params} />
      <LocaleParams value={slugs(locale, decodeURIComponent(slug))} />
      <PostSwitcher />
    </>
  );
}
