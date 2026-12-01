import type { Metadata } from "next";
import { getAlternates } from "@comvi/next";
import { routing } from "@/i18n/routing";
import { PathLinks } from "./PathLinks";

/**
 * The localized-pathnames fixture (lot B-Next, design note F.2): every page renders the
 * `pathnames` key it is (`data-page`) and its params as JSON, plus links to the others.
 */
type Params = Promise<Record<string, string | string[]>>;

/**
 * The page's canonical path: its key with the params filled in, each segment encoded once
 * (Next 15 hands params percent-encoded, a later Next may decode them: both give one form).
 */
const canonicalOf = (key: string, params: Record<string, string | string[]>) =>
  key.replace(/\[{1,2}(?:\.{3})?(\w+)\]{1,2}/g, (_, name: string) =>
    ([] as string[])
      .concat(params[name] ?? [])
      .map((s) => encodeURIComponent(decodeURIComponent(s)))
      .join("/"),
  );

export const pathMetadata =
  (key: string) =>
  async ({ params }: { params: Params }): Promise<Metadata> => {
    const { locale, ...rest } = await params;
    return {
      alternates: getAlternates(routing, { locale: String(locale), href: canonicalOf(key, rest) }),
    };
  };

export async function PathPage({ page, params }: { page: string; params: Params }) {
  const { locale: _locale, ...rest } = await params;
  return (
    <section>
      <p data-testid="path-page" data-page={page} data-params={JSON.stringify(rest)}>
        {page}
      </p>
      <PathLinks />
    </section>
  );
}
