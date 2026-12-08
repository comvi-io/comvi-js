import { expect, type Locator, type Page } from "@playwright/test";

/**
 * The provider's canonical replace on the FIRST render of a document at a prefixed URL the mode
 * does not keep (`/en/sc` under `as-needed`, as a host without the middleware serves it: here
 * the document of the public URL under the prefixed one). Next's App Router installs its History
 * API in an effect that runs after the provider's: a replace through the browser's own drops
 * Next's `__NA` and router tree, and Back to that entry reloads the document. The replace must
 * go through Next's: the URL becomes the public one, the entry keeps the app's own field
 * (`app`), Next's marker and tree, and Back and Forward stay in the document (a window marker,
 * one `load`). `wrapped`: a pass-through wrapper of `history.replaceState` (an analytics
 * script's) is installed before hydration, so the History API is no longer the browser's own
 * before Next's is installed.
 */
export async function expectCanonicalFirstLoad(
  page: Page,
  baseURL: string,
  prefixed: string,
  away: { link: (page: Page) => Locator; path: string },
  wrapped = false,
): Promise<void> {
  const plain = prefixed.replace(/^\/en(?=\/|$)/, "") || "/";
  await page.route(`${baseURL}${prefixed}`, async (route) =>
    route.request().resourceType() === "document"
      ? route.fulfill({ response: await route.fetch({ url: `${baseURL}${plain}` }) })
      : route.fallback(),
  );
  // the app's own field in the entry, before Next's first write (which keeps it)
  await page.addInitScript(
    ([url, wrap]) => {
      if (location.pathname === url) history.replaceState({ app: "sentinel" }, "");
      if (wrap) {
        const own = history.replaceState.bind(history);
        history.replaceState = (data, unused, to) => own(data, unused, to);
      }
    },
    [prefixed, wrapped] as const,
  );
  let loads = 0;
  page.on("load", () => (loads += 1));
  const entry = () =>
    page.evaluate(() => {
      const s = (history.state ?? {}) as Record<string, unknown>;
      return {
        path: location.pathname,
        app: s.app ?? null,
        nextMarker: s.__NA === true,
        nextTree: s.__PRIVATE_NEXTJS_INTERNALS_TREE !== undefined,
        document: (window as unknown as { __doc?: string }).__doc ?? null,
      };
    });
  const at = (path: string, app: string | null) => ({
    path,
    app,
    nextMarker: true,
    nextTree: true,
    document: "same document",
  });

  await page.goto(prefixed);
  await expect(page.locator("html[data-hydrated]")).toHaveCount(1);
  await expect.poll(() => page.evaluate(() => location.pathname)).toBe(plain);
  await page.evaluate(() => ((window as unknown as { __doc: string }).__doc = "same document"));
  expect(await entry(), "the replaced entry").toEqual(at(plain, "sentinel"));

  await away.link(page).click();
  await expect.poll(entry).toEqual(at(away.path, null));
  await page.goBack();
  await expect
    .poll(entry, "Back: the same document, the entry as it was")
    .toEqual(at(plain, "sentinel"));
  await page.goForward();
  await expect.poll(entry, "Forward: the same document").toEqual(at(away.path, null));
  expect(loads, "one document load").toBe(1);
}
