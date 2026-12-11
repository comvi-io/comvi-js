import { test as base, expect, type Page } from "@playwright/test";

/**
 * Run-time catalogs under Cache Components (`test-apps/next16-cc` with its loader on `cdn()`,
 * the `next16-cc-cdn` and `next16-cc-cdn-store` stands): the app was built against the CDN mock
 * (`E2E_CDN_URL`); a translation is then edited on the mock, and after the loader's `revalidate`
 * every kind of page shows it, with the same text in the server HTML and on screen and no
 * hydration error on any load. Then the CDN answers 500: the last good text stays, no error.
 *
 * The pages: a static page (`/uk`), a dynamic segment listed in `generateStaticParams`
 * (`/uk/items/1`), a page that reads cookies (`/uk/cookie`), and a client navigation to the
 * listed segment. Each is loaded twice: the first load after `revalidate` may still answer
 * the old text (stale while revalidating), consistently; the second one has the new text.
 */

const env = (name: string): string => {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set — run this through \`pnpm test-apps:smoke\`.`);
  return value;
};
const CDN = env("E2E_CDN_URL");
const REVALIDATE = Number(env("E2E_CDN_REVALIDATE"));

const cdn = (m: { fail?: string[]; patch?: Record<string, Record<string, string>> }) =>
  fetch(`${CDN}/__mode`, { method: "POST", body: JSON.stringify(m) });
/** The statuses the mock answered for `pair` since its last reset. */
const answered = async (pair: string): Promise<number[]> =>
  ((await (await fetch(`${CDN}/__log`)).json()) as { pair: string; status: number }[])
    .filter((e) => e.pair === pair)
    .map((e) => e.status);

const test = base.extend<{ errors: string[] }>({
  errors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on("console", (m) => {
        if (m.type() === "error") errors.push(m.text());
      });
      page.on("pageerror", (e) => errors.push(String(e)));
      await use(errors);
      expect(errors, "console errors, uncaught errors or hydration errors (React #418)").toEqual(
        [],
      );
    },
    { auto: true },
  ],
});
test.describe.configure({ mode: "serial" });

const OLD = "Привіт, Server!";
const NEW = "Привіт (v2), Server!";
const OLD_ITEM = "Товар 1";
const NEW_ITEM = "Товар (v2) 1";
const PATCH = { "uk:default": { hi: "Привіт (v2), {name}!", item: "Товар (v2) {id}" } };

/** The text of `data-testid` in the HTML the server sent, scripts left out. */
const served = (html: string, id: string) =>
  new RegExp(`data-testid="${id}"[^>]*>([^<]*)<`).exec(
    html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ""),
  )?.[1];

const PAGES = [
  { url: "/uk", id: "server", old: OLD, now: NEW },
  { url: "/uk/items/1", id: "item", old: OLD_ITEM, now: NEW_ITEM },
  { url: "/uk/cookie", id: "cookie", old: OLD, now: NEW },
];

/** Loads `url`: the server HTML's text, the text on screen once hydrated (the same), no error. */
async function load(page: Page, errors: string[], url: string, id: string) {
  const response = await page.goto(url);
  expect(response?.status(), url).toBe(200);
  const html = served(await response!.text(), id);
  await expect(page.locator("html[data-hydrated]")).toHaveCount(1);
  // React reports a mismatch (#418) after hydration; give it the moment it takes
  await page.waitForTimeout(300);
  await expect(page.getByTestId(id), `${url}: the screen shows the server HTML's text`).toHaveText(
    html ?? "<missing>",
  );
  expect(errors, `${url}: no error`).toEqual([]);
  return html;
}

/** From `/uk/cookie`, a client navigation to `/uk/items/1`: the text it shows. */
async function navigate(page: Page, errors: string[]) {
  await load(page, errors, "/uk/cookie", "cookie");
  // a full page load would drop this
  await page.evaluate(() => ((window as unknown as { __spa: number }).__spa = 1));
  await page.getByTestId("item-link").click();
  await expect(page).toHaveURL(/\/uk\/items\/1$/);
  const shown = await page.getByTestId("item").textContent();
  expect(
    await page.evaluate(() => (window as unknown as { __spa?: number }).__spa),
    "a client navigation, not a page load",
  ).toBe(1);
  expect(errors, "client navigation: no error").toEqual([]);
  return shown;
}

const pastRevalidate = (page: Page) => page.waitForTimeout(REVALIDATE * 1000 + 1000);

test.afterAll(async () => {
  await cdn({});
});

test("before the edit: every page shows the build's text, the same in the HTML and on screen", async ({
  page,
  errors,
}) => {
  for (const p of PAGES) expect(await load(page, errors, p.url, p.id)).toBe(p.old);
  expect(await navigate(page, errors)).toBe(OLD_ITEM);
});

test("a translation edited on the CDN: after revalidate, the first load is old or new and consistent, the second one new", async ({
  page,
  errors,
}) => {
  test.setTimeout(60_000);
  await cdn({ patch: PATCH });
  await pastRevalidate(page);
  for (const p of PAGES) {
    expect([p.old, p.now], `${p.url}, first load`).toContain(await load(page, errors, p.url, p.id));
    // the regeneration the first load started has answered
    await page.waitForTimeout(1000);
    expect(await load(page, errors, p.url, p.id), `${p.url}, second load`).toBe(p.now);
    // the Client Component reads the catalog the server handed over: the new one too
    if (p.url === "/uk")
      await expect(page.getByTestId("client")).toContainText("Привіт (v2), Client!");
  }
  expect([OLD_ITEM, NEW_ITEM]).toContain(await navigate(page, errors));
  expect(await navigate(page, errors), "client navigation, second time").toBe(NEW_ITEM);
});

test("the CDN answers 500 at request time: the last good text stays, no error", async ({
  page,
  errors,
}) => {
  test.setTimeout(60_000);
  await fetch(`${CDN}/__reset`, { method: "POST" });
  await cdn({ patch: PATCH, fail: ["uk:default", "en:default"] });
  await pastRevalidate(page);
  for (const p of PAGES)
    for (const round of [1, 2]) {
      expect(await load(page, errors, p.url, p.id), `${p.url}, load ${round}`).toBe(p.now);
      await page.waitForTimeout(1000);
    }
  expect(await navigate(page, errors)).toBe(NEW_ITEM);
  // the server did ask, and got the 500s
  expect(await answered("uk:default")).toContain(500);
});
