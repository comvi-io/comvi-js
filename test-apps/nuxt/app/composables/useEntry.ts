type Entry = { title: string; slugs: Record<string, { slug: string }> };

/**
 * The entry of `/entry/[slug]`, asked once per page: the page's `localeParams` and its setup
 * both call this. The first answer is in `payload.data`, a prerendered page's in `static.data`;
 * `refresh()` asks again.
 */
export const useEntry = (slug: string) =>
  useAsyncData<Entry>(`entry:${slug}`, () => $fetch<Entry>(`/api/entries/${slug}`), {
    getCachedData: (key, app, ctx?: { cause?: string }) =>
      !ctx?.cause || ctx.cause === "initial"
        ? (app.payload.data[key] ?? app.static.data[key])
        : undefined,
  });
