import { cookieOf, expect, hydrated, test } from "./nuxt-variant.helpers";

/**
 * Review R2d stands on a production build with `COMVI_E2E_OPTS=1`: `localeCookie: false`, the
 * detection options, `definePageMeta` route fields and `ssr: false` on `/plurals`, in a browser.
 */
test("O1: a switch records nothing with localeCookie false; a route rendered in the browser only is translated there", async ({
  page,
}) => {
  await page.goto("/de/ueber-uns");
  await hydrated(page);
  await page.getByTestId("switch-uk").click();
  await expect(page.locator("html")).toHaveAttribute("lang", "uk-UA");
  expect(await cookieOf(page)).toBeUndefined();
  await page.goto("/de/plurals");
  await expect(page.getByTestId("plural-1")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "de-DE");
});

test("O2: the definePageMeta page in the browser: a switch keeps its path", async ({ page }) => {
  await page.goto("/de/meta-page");
  await hydrated(page);
  await expect(page.getByTestId("switch-uk")).toHaveAttribute("href", "/uk/meta-page");
});

test("O2b: `definePageMeta({ localeParams })` on a route rendered in the browser only: the function runs on the first load", async ({
  page,
}) => {
  await page.goto("/entry/world");
  await expect(page.getByTestId("entry-title")).toBeVisible();
  await expect(page.getByTestId("switch-uk")).toHaveAttribute("href", "/uk/entry/svit");
});

const MOCK = process.env.E2E_MOCK_URL!;
const mock = (route: string, body?: unknown) =>
  fetch(
    `${MOCK}/${route}`,
    body === undefined ? {} : { method: "POST", body: JSON.stringify(body) },
  );

test("O3: one catalog store above the factory: concurrent and later server renders of a locale make one catalog request per locale and namespace", async ({
  request,
}) => {
  await mock("__reset", {});
  // A pair no earlier check of the run loads (a stored catalog is answered for 60 s without a
  // request). Held while the first renders wait for it: they ask the store at the same time.
  await mock("__mode", { hold: ["ar:admin"] });
  const first = Array.from({ length: 3 }, () =>
    request.get("/ar/admin", { headers: { "accept-language": "en" } }),
  );
  await expect
    .poll(async () => (await (await mock("__held")).json()) as string[])
    .toContain("ar:admin");
  await mock("__release", { pair: "ar:admin" });
  const later = [];
  for (const r of await Promise.all(first)) later.push(r);
  for (let i = 0; i < 2; i++)
    later.push(await request.get("/ar/admin", { headers: { "accept-language": "en" } }));
  for (const r of later) {
    expect(r.status()).toBe(200);
    expect(await r.text()).toContain('lang="ar-SA"');
  }
  const asked = ((await (await mock("__log")).json()) as Array<{ pair: string }>)
    .map((e) => e.pair)
    .filter((p) => p.startsWith("ar:"));
  expect(asked).toContain("ar:admin");
  expect(asked.filter((p, i) => asked.indexOf(p) !== i)).toEqual([]);
});
