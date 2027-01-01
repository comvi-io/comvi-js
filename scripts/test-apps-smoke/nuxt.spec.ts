import fs from "node:fs";
import path from "node:path";
import { test as base, expect, type Page, type APIRequestContext } from "@playwright/test";
import { expectNoD1Code, push } from "./nuxt-variant.helpers";

/**
 * Lot 7 scenarios (owner brief 2026-11-11 §5) on a production build of `test-apps/nuxt4`
 * (Nuxt 4) and `test-apps/nuxt` (Nuxt 3), run by `run.mjs` after its HTTP checks. The app
 * reads its catalogs through its own route (`server/api/i18n/[locale]/[ns].get.ts`, the
 * private source: a secret and an access rule on the server), which reads them from the
 * mock of `catalog-mock.mjs`; the tests steer the mock per (locale, namespace) pair: a
 * held request, a failed one, an empty one. A browser load is a request of the page to
 * `/api/i18n/…`, counted here; a server render's load is in-process and never reaches the
 * browser. Every wait is on a concrete state (a held request, a text, the hydration
 * marker), never on time. Every test fails on its own on a `console.error`, a console
 * warning, an uncaught error or an unhandled rejection.
 */

const env = (name: string): string => {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set — run this through \`pnpm test-apps:smoke\`.`);
  return value;
};
const MOCK = env("E2E_MOCK_URL");
const APP_DIR = env("E2E_APP_DIR");
const LOCALES = env("E2E_LOCALES_DIR");
const BASE = env("E2E_BASE_URL");

type Entry = { pair: string; from: "server" | "browser"; status: number };
const mock = {
  mode: (m: { hold?: string[]; fail?: string[]; empty?: string[] }) =>
    fetch(`${MOCK}/__mode`, { method: "POST", body: JSON.stringify(m) }),
  release: (pair: string) =>
    fetch(`${MOCK}/__release`, { method: "POST", body: JSON.stringify({ pair }) }),
  reset: () => fetch(`${MOCK}/__reset`, { method: "POST" }),
  log: async (): Promise<Entry[]> => (await fetch(`${MOCK}/__log`)).json(),
  held: async (): Promise<string[]> => (await fetch(`${MOCK}/__held`)).json(),
};
const catalog = (locale: string, ns = "default"): Record<string, any> =>
  JSON.parse(
    fs.readFileSync(
      path.join(LOCALES, ns === "default" ? `${locale}.json` : `${ns}/${locale}.json`),
      "utf8",
    ),
  );

const test = base.extend<{ errors: string[]; asked: string[] }>({
  // Browser time zone UTC; the server formats in Pacific/Kiritimati (UTC+14). Signed in:
  // the `account` namespace is for a session only.
  context: async ({ browser }, use) => {
    const context = await browser.newContext({ timezoneId: "UTC", locale: "en-US" });
    await context.addCookies([{ name: "session", value: "ok", url: BASE }]);
    await use(context);
    await context.close();
  },
  errors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on("console", (m) => {
        // A failed catalog request is the scenario itself (the browser logs every non-2xx
        // response); its report is the app's `onError`.
        if (
          /^Failed to load resource: the server responded with a status of (500|401|404)/.test(
            m.text(),
          )
        )
          return;
        if (m.type() === "error" || m.type() === "warning") errors.push(`${m.type()}: ${m.text()}`);
      });
      page.on("pageerror", (e) => errors.push(String(e)));
      await page.addInitScript(() =>
        addEventListener("unhandledrejection", (e) =>
          console.error(`unhandled rejection: ${String(e.reason)}`),
        ),
      );
      await mock.reset();
      await use(errors);
      expect(errors, "console errors and warnings, uncaught errors").toEqual([]);
    },
    { auto: true },
  ],
  // Every catalog the BROWSER asked for (`locale/ns`), in order.
  asked: [
    async ({ page }, use) => {
      const asked: string[] = [];
      page.on("request", (r) => {
        const m = /\/api\/i18n\/(.+)$/.exec(new URL(r.url()).pathname);
        if (m) asked.push(m[1]!);
      });
      await use(asked);
    },
    { auto: true },
  ],
});

const hydrated = (page: Page) => expect(page.locator("html[data-hydrated]")).toHaveCount(1);
const id = (page: Page, testId: string) => page.getByTestId(testId);
/** The markup of `html` without scripts: what is on screen before JavaScript runs. */
const markup = (html: string) => html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
const testText = (html: string, testId: string) =>
  new RegExp(`data-testid="${testId}"[^>]*>([^<]*)`).exec(markup(html))?.[1]?.trim();
const testAttr = (html: string, testId: string, attr: string) =>
  new RegExp(
    `<[^>]*${attr}="([^"]*)"[^>]*data-testid="${testId}"|data-testid="${testId}"[^>]*${attr}="([^"]*)"`,
  )
    .exec(markup(html))
    ?.slice(1)
    .find(Boolean);
const htmlAttr = (html: string, attr: string) =>
  new RegExp(`\\s${attr}="([^"]*)"`).exec(/<html\b[^>]*>/i.exec(html)![0])?.[1];
const get = async (request: APIRequestContext, url: string, headers: Record<string, string> = {}) =>
  request.get(url, { headers: { "accept-language": "en", ...headers }, maxRedirects: 0 });
const cookieOf = async (page: Page) =>
  (await page.context().cookies()).find((c) => c.name === "comvi_locale")?.value;
/** Every text `testId` shows from now on, in order (a MutationObserver). */
const watchTexts = (page: Page, testId: string) =>
  page.evaluate((tid) => {
    const seen: string[] = ((window as unknown as { __seen: string[] }).__seen = []);
    const read = () => {
      const t = document.querySelector(`[data-testid="${tid}"]`)?.textContent?.trim() ?? "<none>";
      if (t !== seen[seen.length - 1]) seen.push(t);
    };
    read();
    new MutationObserver(read).observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
    });
  }, testId);
const seenTexts = (page: Page) =>
  page.evaluate(() => (window as unknown as { __seen: string[] }).__seen);

const EN = catalog("en");
const UK = catalog("uk");
const DE = catalog("de");
const EN_ADMIN = catalog("en", "admin");
const UK_ADMIN = catalog("uk", "admin");
const DE_ADMIN = catalog("de", "admin");
const FR_ADMIN = catalog("fr", "admin");
const EN_ACCOUNT = catalog("en", "account");

test("1: the recipe on the first render: text, $t, param, plural, nested rich text, formatting; hydration keeps it and asks for nothing", async ({
  page,
  request,
  asked,
}) => {
  const html = await (await get(request, "/uk")).text();
  expect(htmlAttr(html, "lang")).toBe("uk-UA");
  expect(htmlAttr(html, "dir")).toBe("ltr");
  expect(testText(html, "title")).toBe(UK["home.title"]);
  expect(testText(html, "dollar-t")).toBe(UK["home.subtitle"]);
  expect(testText(html, "param")).toBe(UK["home.intro"].replace("{name}", "Ada"));
  expect(testText(html, "plural")).toMatch(/^2 /);
  expect(testText(html, "number")).toMatch(/^1\s234,5$/);
  // 2026-01-01 23:30 UTC in Pacific/Kiritimati (the configured zone) is 2 January, 13:30
  // (in UTC, the browser's zone, it would be 1 January, 23:30).
  expect(testText(html, "date")).toBe("02.01 13:30");
  // Nested rich text: <link><bold>…</bold></link> → <a><b>…</b></a>.
  expect(markup(html)).toMatch(
    /data-testid="rich">(?:<!--\[-->)?[^<]*<a href="https:\/\/comvi.io\/docs"><b>[^<]+<\/b><\/a>/,
  );
  await page.goto("/uk");
  await hydrated(page);
  for (const tid of ["title", "dollar-t", "param", "plural", "number", "date"])
    await expect(id(page, tid)).toHaveText(testText(html, tid)!);
  await expect(id(page, "rich").locator("a > b")).toHaveCount(1);
  await page.waitForLoadState("networkidle");
  expect(asked).toEqual([]);
});

test("1b: relative time hydrates on the server's clock, then moves to the browser's at the mount (C8)", async ({
  page,
  request,
}) => {
  const html = await (await get(request, "/uk")).text();
  // The browser's clock is decades after the server's: one Date.now for the whole page.
  await page.clock.setFixedTime(Date.UTC(2099, 0, 1));
  await page.goto("/uk");
  await hydrated(page);
  // 2026-01-01 23:30 UTC seen from 2099-01-01: 73 years. The hydration matched the server's
  // text (a mismatch fails the test on its console report); the mount moved it to this clock.
  const live = new Intl.RelativeTimeFormat("uk", { numeric: "always" }).format(-73, "year");
  // The server rendered the line, on its own clock.
  expect(testText(html, "relative")).toMatch(/\S/);
  expect(testText(html, "relative")).not.toBe(live);
  await expect(id(page, "relative")).toHaveText(live);
});

test("2: the snapshot is a fallback chain: a server null with and without a fallback, a regional locale, an empty catalog — hydration asks for nothing and shows the server's branch", async ({
  page,
  request,
  asked,
}) => {
  const cases: Array<{
    name: string;
    url: string;
    mode: { fail?: string[]; empty?: string[] };
    title: string;
    ready: string;
  }> = [
    {
      name: "uk:admin ok",
      url: "/uk/admin",
      mode: {},
      title: UK_ADMIN.welcome_admin,
      ready: "true",
    },
    {
      name: "uk:admin null, the fallback en in place",
      url: "/uk/admin",
      mode: { fail: ["uk:admin"] },
      title: EN_ADMIN.welcome_admin,
      ready: "true",
    },
    {
      name: "uk:admin and en:admin null: nothing in the chain",
      url: "/uk/admin",
      mode: { fail: ["uk:admin", "en:admin"] },
      title: "unavailable",
      ready: "false",
    },
    {
      name: "de-AT: no catalog of its own (null), its parent de, then en",
      url: "/de-AT/admin",
      mode: {},
      title: DE_ADMIN.welcome_admin,
      ready: "true",
    },
    {
      name: "uk:admin empty ({}): in place, every key missing → the fallback's text",
      url: "/uk/admin",
      mode: { empty: ["uk:admin"] },
      title: EN_ADMIN.welcome_admin,
      ready: "true",
    },
  ];
  for (const c of cases) {
    await mock.reset();
    await mock.mode(c.mode);
    const html = await (await get(request, c.url)).text();
    expect(testText(html, "admin-title"), c.name).toBe(c.title);
    expect(testAttr(html, "admin", "data-ready"), c.name).toBe(c.ready);
    expect(testAttr(html, "admin", "data-loading"), c.name).toBe("false");
    await page.goto(c.url);
    await hydrated(page);
    await page.waitForLoadState("networkidle");
    await expect(id(page, "admin-title"), c.name).toHaveText(c.title);
    await expect(id(page, "admin"), c.name).toHaveAttribute("data-ready", c.ready);
    await expect(id(page, "admin"), c.name).toHaveAttribute("data-loading", "false");
    expect(asked, `${c.name}: browser loads at hydration`).toEqual([]);
    if (c.url.startsWith("/de-AT"))
      // The regional locale: its own pairs failed on the server (no file: `null`) in both
      // renders (the request above and the page load), its parent's and the fallback's
      // loaded — all handed over, none asked again by the browser.
      expect(
        (await mock.log()).filter((e) => e.pair.startsWith("de-AT:")).map((e) => e.status),
      ).toEqual([404, 404, 404, 404]);
  }
});

test("2b: inline comvi.messages: their locale renders from the bundle, no payload carries them, hydration asks for nothing", async ({
  page,
  request,
  asked,
}) => {
  const ES = catalog("es");
  const payload = (html: string) =>
    /<script type="application\/json"[^>]*id="__NUXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(
      html,
    )![1]!;
  // Another locale's page: the inline es catalog is in place on its instance, but the
  // browser has it from the bundle, so the payload does not carry it.
  expect(payload(await (await get(request, "/uk")).text())).not.toContain(ES["home.title"]);
  const html = await (await get(request, "/es")).text();
  expect(testText(html, "title")).toBe(ES["home.title"]);
  expect(payload(html)).not.toContain(ES["home.title"]);
  expect((await mock.log()).filter((e) => e.pair === "es:default")).toEqual([]);
  await page.goto("/es");
  await hydrated(page);
  await page.waitForLoadState("networkidle");
  await expect(id(page, "title")).toHaveText(ES["home.title"]);
  await expect(id(page, "param")).toHaveText(testText(html, "param")!);
  expect(asked).toEqual([]);
});

for (const first of ["de", "uk"] as const) {
  test(`3: two parallel requests in uk and de, ${first} answered first, each in its own locale`, async ({
    request,
  }) => {
    await mock.mode({ hold: ["uk:admin", "de:admin"] });
    const uk = get(request, "/uk/admin").then((r) => r.text());
    const de = get(request, "/de/admin").then((r) => r.text());
    await expect.poll(async () => (await mock.held()).sort()).toEqual(["de:admin", "uk:admin"]);
    await mock.release(`${first}:admin`);
    await (first === "de" ? de : uk);
    await mock.release(`${first === "de" ? "uk" : "de"}:admin`);
    const [ukHtml, deHtml] = await Promise.all([uk, de]);
    expect(htmlAttr(ukHtml, "lang")).toBe("uk-UA");
    expect(htmlAttr(deHtml, "lang")).toBe("de-DE");
    expect(testText(ukHtml, "admin-title")).toBe(UK_ADMIN.welcome_admin);
    expect(testText(deHtml, "admin-title")).toBe(DE_ADMIN.welcome_admin);
    expect(testText(ukHtml, "nav-locale")).toBe("uk");
    expect(testText(deHtml, "nav-locale")).toBe("de");
    // Each payload carries its own locale only.
    expect(ukHtml).not.toContain(DE_ADMIN.welcome_admin);
    expect(deHtml).not.toContain(UK_ADMIN.welcome_admin);
  });
}

test("4: a page namespace the layout does not use, on a client navigation: one browser load; the layout keeps its state", async ({
  page,
  asked,
}) => {
  await page.goto("/");
  await hydrated(page);
  await id(page, "layout-count").click();
  await id(page, "nav-admin").click();
  await expect(id(page, "admin-title")).toHaveText(EN_ADMIN.welcome_admin);
  await expect(id(page, "layout-count")).toHaveText("1");
  expect(asked).toEqual(["en/admin"]);
  // Back home and again: the catalog is in place, nothing is asked.
  await id(page, "nav-home").click();
  await expect(id(page, "title")).toHaveText(EN["home.title"]);
  await id(page, "nav-admin").click();
  await expect(id(page, "admin-title")).toHaveText(EN_ADMIN.welcome_admin);
  expect(asked).toEqual(["en/admin"]);
});

test("5: switching the language is a navigation: URL, text, cookie and <html lang dir> move together; the layout keeps its state", async ({
  page,
  asked,
}) => {
  await page.goto("/admin");
  await hydrated(page);
  await id(page, "layout-count").click();
  await watchTexts(page, "admin-title");
  await id(page, "switch-uk").click();
  await expect(page).toHaveURL(/\/uk\/admin$/);
  await expect(id(page, "admin-title")).toHaveText(UK_ADMIN.welcome_admin);
  await expect(id(page, "nav-locale")).toHaveText("uk");
  await expect(page.locator("html")).toHaveAttribute("lang", "uk-UA");
  await expect(id(page, "layout-count")).toHaveText("1");
  expect(await cookieOf(page)).toBe("uk");
  expect(asked.sort()).toEqual(["uk/admin", "uk/default"]);
  // The old text stayed until the new catalogs were in: no loading branch, no key.
  expect(await seenTexts(page)).toEqual([EN_ADMIN.welcome_admin, UK_ADMIN.welcome_admin]);
  // Arabic: right to left.
  await page.goto("/ar");
  await hydrated(page);
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await id(page, "switch-de").click();
  await expect(page).toHaveURL(/\/de$/);
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  await expect(page.locator("html")).toHaveAttribute("lang", "de-DE");
  // Back to the default locale: the unprefixed URL, and the cookie records it.
  await id(page, "switch-en").click();
  await expect(page).toHaveURL(new RegExp(`${BASE}/$`));
  await expect(id(page, "title")).toHaveText(EN["home.title"]);
  expect(await cookieOf(page)).toBe("en");
});

test("5b: back and forward to the default locale's unprefixed URL, where a switch to it landed, record it", async ({
  page,
}) => {
  const at = async (url: RegExp, locale: string) => {
    await expect(page).toHaveURL(url);
    await expect(id(page, "nav-locale")).toHaveText(locale);
    await expect.poll(() => cookieOf(page)).toBe(locale);
  };
  await page.goto("/uk/admin");
  await hydrated(page);
  await id(page, "switch-de").click();
  await at(/\/de\/admin$/, "de");
  await id(page, "switch-en").click();
  await at(new RegExp(`${BASE}/admin$`), "en");
  await page.goBack();
  await at(/\/de\/admin$/, "de");
  await page.goForward();
  await at(new RegExp(`${BASE}/admin$`), "en");
  // A new visit to / follows the cookie: English, no redirect to /de.
  await page.goto("/");
  await expect(page).toHaveURL(new RegExp(`${BASE}/$`));
});

test("6: fast consecutive navigations: the older switch never lands", async ({ page }) => {
  await page.goto("/admin");
  await hydrated(page);
  await watchTexts(page, "admin-title");
  await mock.mode({ hold: ["uk:admin"] });
  await id(page, "switch-uk").click();
  await expect.poll(mock.held).toContain("uk:admin");
  await id(page, "switch-de").click();
  await expect(id(page, "admin-title")).toHaveText(DE_ADMIN.welcome_admin);
  await expect(page).toHaveURL(/\/de\/admin$/);
  await mock.release("uk:admin");
  await expect
    .poll(async () => (await mock.log()).find((e) => e.pair === "uk:admin")?.status)
    .toBe(200);
  await page.waitForLoadState("networkidle");
  await expect(id(page, "admin-title")).toHaveText(DE_ADMIN.welcome_admin);
  await expect(id(page, "nav-locale")).toHaveText("de");
  await expect(page.locator("html")).toHaveAttribute("lang", "de-DE");
  await expect(page).toHaveURL(/\/de\/admin$/);
  expect(await cookieOf(page)).toBe("de");
  expect(await seenTexts(page)).not.toContain(UK_ADMIN.welcome_admin);
});

test("6b: a pending switch is superseded by a navigation that stays in the locale on screen", async ({
  page,
}) => {
  await page.goto("/admin");
  await hydrated(page);
  await mock.mode({ hold: ["uk:admin"] });
  await id(page, "switch-uk").click();
  await expect.poll(mock.held).toContain("uk:admin");
  // An ordinary link in the locale on screen, while uk is still loading.
  await id(page, "nav-plurals").click();
  await expect(page).toHaveURL(new RegExp(`${BASE}/plurals$`));
  await mock.release("uk:admin");
  await expect
    .poll(async () => (await mock.log()).find((e) => e.pair === "uk:admin")?.status)
    .toBe(200);
  await page.waitForLoadState("networkidle");
  await expect(page).toHaveURL(new RegExp(`${BASE}/plurals$`));
  await expect(id(page, "nav-locale")).toHaveText("en");
  await expect(page.locator("html")).toHaveAttribute("lang", "en-US");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(EN["plurals.title"]);
  expect(await cookieOf(page)).toBeUndefined();
});

test("6c: a <NuxtLinkLocale locale> switch superseded by a link in the locale on screen leaves the cookie of the locale on screen", async ({
  page,
  request,
}) => {
  await page.goto("/admin");
  await hydrated(page);
  await mock.mode({ hold: ["uk:admin"] });
  await id(page, "link-uk").click();
  await expect.poll(mock.held).toContain("uk:admin");
  await id(page, "nav-plurals").click();
  await expect(page).toHaveURL(new RegExp(`${BASE}/plurals$`));
  await mock.release("uk:admin");
  await expect
    .poll(async () => (await mock.log()).find((e) => e.pair === "uk:admin")?.status)
    .toBe(200);
  await page.waitForLoadState("networkidle");
  await expect(id(page, "nav-locale")).toHaveText("en");
  await expect(page.locator("html")).toHaveAttribute("lang", "en-US");
  // `/plurals` is the default locale's unprefixed URL: it records no cookie (routing
  // contract 2.4), and the superseded switch recorded none either. A late write would land
  // with the held catalog (waited for above) or at the next navigation's commit: one more
  // navigation, then a single read, so a write that comes late is seen.
  await id(page, "nav-home").click();
  await expect(page).toHaveURL(new RegExp(`${BASE}/$`));
  await page.waitForLoadState("networkidle");
  expect(await cookieOf(page)).toBeUndefined();
  // The next visit to the root with what the browser holds: the English root.
  const held = (await page.context().cookies()).map((c) => `${c.name}=${c.value}`).join("; ");
  const r = await get(request, "/", { cookie: held });
  expect(r.status()).toBe(200);
});

test("6d: a real stored preference survives an unrelated switch that a navigation in the locale on screen cancelled", async ({
  page,
}) => {
  await page.context().addCookies([{ name: "comvi_locale", value: "uk", url: BASE }]);
  await page.goto("/admin");
  await hydrated(page);
  await expect(id(page, "nav-locale")).toHaveText("en");
  await mock.mode({ hold: ["de:admin"] });
  await id(page, "switch-de").click();
  await expect.poll(mock.held).toContain("de:admin");
  await id(page, "nav-plurals").click();
  await expect(page).toHaveURL(new RegExp(`${BASE}/plurals$`));
  await mock.release("de:admin");
  await page.waitForLoadState("networkidle");
  await expect(id(page, "nav-locale")).toHaveText("en");
  expect(await cookieOf(page)).toBe("uk");
});

test("6e: after a cancelled <NuxtLinkLocale locale> click, the root resolves from the cookie, not from the cancelled choice", async ({
  page,
}) => {
  await page.goto("/admin");
  await hydrated(page);
  await mock.mode({ hold: ["uk:admin"] });
  await id(page, "link-uk").click();
  await expect.poll(mock.held).toContain("uk:admin");
  // The root names no locale: it reads the cookie, which the cancelled click did not touch.
  await id(page, "nav-home").click();
  await expect(page).toHaveURL(new RegExp(`${BASE}/$`));
  await mock.release("uk:admin");
  await page.waitForLoadState("networkidle");
  await expect(id(page, "nav-locale")).toHaveText("en");
  await expect(id(page, "title")).toHaveText(EN["home.title"]);
  // Every page here is the default locale's unprefixed URL: nothing records a cookie.
  expect(await cookieOf(page)).toBeUndefined();
});

// The user's own code navigating while a switch loads: every way an app navigates is an
// ordinary navigation that supersedes the pending switch (a `<NuxtLink>` is 6b).
for (const [how, action] of [
  ["router.push() from a click", (page: Page) => id(page, "push-plurals").click()],
  ["navigateTo() from a click", (page: Page) => id(page, "goto-plurals").click()],
  [
    "await navigateTo() in an async handler",
    (page: Page) => id(page, "await-goto-plurals").click(),
  ],
] as const) {
  test(`6f: ${how} while a switch loads navigates and supersedes the switch`, async ({ page }) => {
    await page.goto("/admin");
    await hydrated(page);
    await mock.mode({ hold: ["uk:admin"] });
    await id(page, "switch-uk").click();
    await expect.poll(mock.held).toContain("uk:admin");
    await action(page);
    await expect(page).toHaveURL(new RegExp(`${BASE}/plurals$`));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(EN["plurals.title"]);
    await mock.release("uk:admin");
    await expect
      .poll(async () => (await mock.log()).find((e) => e.pair === "uk:admin")?.status)
      .toBe(200);
    await page.waitForLoadState("networkidle");
    await expect(page).toHaveURL(new RegExp(`${BASE}/plurals$`));
    await expect(id(page, "nav-locale")).toHaveText("en");
    expect(await cookieOf(page)).toBeUndefined();
  });
}

test("6g: a <select> switcher on navigateTo() picking a second and a third language while the earlier ones load: the last lands", async ({
  page,
}) => {
  await page.goto("/admin");
  await hydrated(page);
  await watchTexts(page, "admin-title");
  await mock.mode({ hold: ["uk:admin", "de:admin"] });
  await id(page, "select-locale").selectOption("uk");
  await expect.poll(mock.held).toContain("uk:admin");
  await id(page, "select-locale").selectOption("de");
  await expect.poll(mock.held).toContain("de:admin");
  await expect(page).toHaveURL(new RegExp(`${BASE}/admin$`));
  // The superseded uk load ends while de still loads: the third pick still navigates.
  await mock.release("uk:admin");
  await expect
    .poll(async () => (await mock.log()).find((e) => e.pair === "uk:admin")?.status)
    .toBe(200);
  await id(page, "select-locale").selectOption("fr");
  await expect(page).toHaveURL(/\/fr\/admin$/);
  await expect(id(page, "admin-title")).toHaveText(FR_ADMIN.welcome_admin);
  await mock.release("de:admin");
  await expect
    .poll(async () => (await mock.log()).find((e) => e.pair === "de:admin")?.status)
    .toBe(200);
  await page.waitForLoadState("networkidle");
  await expect(page).toHaveURL(/\/fr\/admin$/);
  await expect(id(page, "nav-locale")).toHaveText("fr");
  expect(await cookieOf(page)).toBe("fr");
  const seen = await seenTexts(page);
  expect(seen).not.toContain(UK_ADMIN.welcome_admin);
  expect(seen).not.toContain(DE_ADMIN.welcome_admin);
});

test("6h: browser back and forward while a switch loads navigate and supersede the switch", async ({
  page,
}) => {
  await page.goto("/plurals");
  await hydrated(page);
  await id(page, "nav-admin").click();
  await expect(id(page, "admin-title")).toHaveText(EN_ADMIN.welcome_admin);
  await mock.mode({ hold: ["uk:admin", "uk:default"] });
  await id(page, "switch-uk").click();
  await expect.poll(mock.held).toContain("uk:admin");
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`${BASE}/plurals$`));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(EN["plurals.title"]);
  // Forward from a pending switch on this page: /uk/plurals waits for uk:default.
  await id(page, "switch-uk").click();
  await page.goForward();
  await expect(page).toHaveURL(new RegExp(`${BASE}/admin$`));
  await expect(id(page, "admin-title")).toHaveText(EN_ADMIN.welcome_admin);
  await mock.release("uk:admin");
  await mock.release("uk:default");
  await page.waitForLoadState("networkidle");
  await expect(page).toHaveURL(new RegExp(`${BASE}/admin$`));
  await expect(id(page, "nav-locale")).toHaveText("en");
  expect(await cookieOf(page)).toBeUndefined();
});

test("6i: a click on a link to the page on screen while a switch loads supersedes it: URL, text, <html lang> and cookie stay together", async ({
  page,
}) => {
  await page.goto("/uk/admin");
  await hydrated(page);
  await watchTexts(page, "admin-title");
  await mock.mode({ hold: ["de:admin"] });
  await id(page, "switch-de").click();
  await expect.poll(mock.held).toContain("de:admin");
  // The admin link of the nav: the page on screen, `/uk/admin` (a duplicate navigation).
  await id(page, "nav-admin").click();
  await mock.release("de:admin");
  await expect
    .poll(async () => (await mock.log()).find((e) => e.pair === "de:admin")?.status)
    .toBe(200);
  await page.waitForLoadState("networkidle");
  await expect(page).toHaveURL(/\/uk\/admin$/);
  await expect(id(page, "nav-locale")).toHaveText("uk");
  await expect(id(page, "admin-title")).toHaveText(UK_ADMIN.welcome_admin);
  await expect(page.locator("html")).toHaveAttribute("lang", "uk-UA");
  expect(await cookieOf(page)).toBe("uk");
  expect(await seenTexts(page)).not.toContain(DE_ADMIN.welcome_admin);
});

test("6j: the current language of the switcher clicked while a <NuxtLinkLocale locale> to another page loads: the user stays on the page on screen", async ({
  page,
}) => {
  await page.goto("/plurals");
  await hydrated(page);
  await mock.mode({ hold: ["uk:default"] });
  await id(page, "link-uk").click();
  await expect.poll(mock.held).toContain("uk:default");
  await id(page, "switch-en").click();
  await mock.release("uk:default");
  await expect
    .poll(async () => (await mock.log()).find((e) => e.pair === "uk:default")?.status)
    .toBe(200);
  await page.waitForLoadState("networkidle");
  await expect(page).toHaveURL(new RegExp(`${BASE}/plurals$`));
  await expect(id(page, "nav-locale")).toHaveText("en");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(EN["plurals.title"]);
  await expect(page.locator("html")).toHaveAttribute("lang", "en-US");
  expect(await cookieOf(page)).toBeUndefined();
});

test("6k: a switch to a page whose own middleware redirects, superseded while its catalogs load: that middleware does not navigate over the newer navigation", async ({
  page,
}) => {
  await page.goto("/guarded?bounce");
  await hydrated(page);
  await mock.mode({ hold: ["uk:default"] });
  await id(page, "guarded-uk").click();
  await expect.poll(mock.held).toContain("uk:default");
  await id(page, "guarded-de").click();
  await expect(id(page, "guarded-title")).toHaveText(DE["home.title"]);
  await expect(page).toHaveURL(/\/de\/guarded\?bounce$/);
  await mock.release("uk:default");
  await expect
    .poll(async () => (await mock.log()).find((e) => e.pair === "uk:default")?.status)
    .toBe(200);
  await page.waitForLoadState("networkidle");
  await expect(page).toHaveURL(/\/de\/guarded\?bounce$/);
  await expect(id(page, "guarded-title")).toHaveText(DE["home.title"]);
  await expect(id(page, "nav-locale")).toHaveText("de");
  await expect(page.locator("html")).toHaveAttribute("lang", "de-DE");
  expect(await cookieOf(page)).toBe("de");
});

test("7: a load error on a client navigation, nothing in the chain: unavailable, nothing unhandled; a revisit asks nothing; Retry loads", async ({
  page,
  asked,
}) => {
  await page.goto("/uk");
  await hydrated(page);
  await mock.mode({ fail: ["uk:admin", "en:admin"] });
  await id(page, "nav-admin").click();
  await expect(id(page, "admin-title")).toHaveText(/^\s*unavailable/);
  await expect(id(page, "admin")).toHaveAttribute("data-loading", "false");
  expect(asked.sort()).toEqual(["en/admin", "uk/admin"]);
  await id(page, "nav-home").click();
  await expect(id(page, "title")).toHaveText(UK["home.title"]);
  await id(page, "nav-admin").click();
  await expect(id(page, "admin-title")).toHaveText(/^\s*unavailable/);
  expect(asked).toHaveLength(2);
  await mock.mode({});
  await id(page, "retry-load").click();
  await expect(id(page, "admin-title")).toHaveText(UK_ADMIN.welcome_admin);
});

test("8: a switch that fails (no catalog of the target): the locale on screen stays, the URL follows it, the cookie too", async ({
  page,
}) => {
  await page.goto("/admin");
  await hydrated(page);
  await mock.mode({ fail: ["fr:default", "fr:admin"] });
  await id(page, "switch-fr").click();
  await expect.poll(async () => (await mock.log()).some((e) => e.pair === "fr:admin")).toBe(true);
  await page.waitForLoadState("networkidle");
  await expect(page).toHaveURL(new RegExp(`${BASE}/admin$`));
  await expect(id(page, "nav-locale")).toHaveText("en");
  await expect(id(page, "admin-title")).toHaveText(EN_ADMIN.welcome_admin);
  await expect(page.locator("html")).toHaveAttribute("lang", "en-US");
  // The failed switch recorded nothing, and /admin is the default locale's unprefixed URL.
  expect(await cookieOf(page)).toBeUndefined();
});

test("9: a direct setLocale() in a prefix mode is a switch: it navigates to the page's URL in the new locale; URL, text, cookie and <html lang> follow", async ({
  page,
}) => {
  await page.goto("/");
  await hydrated(page);
  await id(page, "direct-uk").click();
  await expect(page).toHaveURL(new RegExp(`${BASE}/uk$`));
  await expect(id(page, "title")).toHaveText(UK["home.title"]);
  await expect(id(page, "nav-locale")).toHaveText("uk");
  await expect(page.locator("html")).toHaveAttribute("lang", "uk-UA");
  await expect.poll(() => cookieOf(page)).toBe("uk");
  // A page other than the root: its own URL in uk.
  await page.goto("/admin");
  await hydrated(page);
  await expect(id(page, "nav-locale")).toHaveText("en");
  await id(page, "direct-uk").click();
  await expect(page).toHaveURL(/\/uk\/admin$/);
  await expect(id(page, "admin-title")).toHaveText(UK_ADMIN.welcome_admin);
  await expect(page.locator("html")).toHaveAttribute("lang", "uk-UA");
  expect(await cookieOf(page)).toBe("uk");
});

test("9b: setLocale() awaited in a page's <script setup> while the app hydrates, to the locale on screen and to another: the page hydrates and stays interactive; the text and the cookie follow, the URL stays", async ({
  page,
}) => {
  for (const [to, lang, cookie] of [
    ["en", "en-US", undefined],
    ["uk", "uk-UA", "uk"],
  ] as const) {
    await page.goto(`/hydrate-switch?to=${to}`);
    await hydrated(page);
    await id(page, "hydrate-click").click();
    await expect(id(page, "hydrate-click")).toHaveText("1");
    await expect(id(page, "nav-locale")).toHaveText(to);
    await expect(page.locator("html")).toHaveAttribute("lang", lang);
    await expect(page).toHaveURL(new RegExp(`${BASE}/hydrate-switch\\?to=${to}$`));
    expect(await cookieOf(page)).toBe(cookie);
  }
});

test("10: the cookie: one writer, one Set-Cookie; detection on the root, a stored preference kept on a path-implied default", async ({
  request,
}) => {
  const setCookies = (r: Awaited<ReturnType<typeof get>>) =>
    r
      .headersArray()
      .filter((h) => h.name.toLowerCase() === "set-cookie" && h.value.startsWith("comvi_locale="))
      .map((h) => h.value.split(";")[0]);
  // The root names no locale: the cookie decides, a redirect follows.
  let r = await get(request, "/", { cookie: "comvi_locale=de" });
  expect(r.status()).toBe(307);
  expect(new URL(r.headers().location!, BASE).pathname).toBe("/de");
  expect(setCookies(r)).toEqual([]);
  // A prefixless non-root path is the default locale's URL; the stored preference stays.
  r = await get(request, "/admin", { cookie: "comvi_locale=de" });
  expect(r.status()).toBe(200);
  expect(testText(await r.text(), "nav-locale")).toBe("en");
  expect(setCookies(r)).toEqual([]);
  // A URL that names a locale records it, once.
  r = await get(request, "/uk/admin", { cookie: "comvi_locale=de" });
  expect(setCookies(r)).toEqual(["comvi_locale=uk"]);
  r = await get(request, "/uk/admin", { cookie: "comvi_locale=uk" });
  expect(setCookies(r)).toEqual([]);
  // Accept-Language on the root, no cookie: the redirect and the record.
  // (`cookie: ""`: the request context keeps the cookies of the steps above.)
  r = await get(request, "/", { "accept-language": "uk", cookie: "" });
  expect(new URL(r.headers().location!, BASE).pathname).toBe("/uk");
  expect(setCookies(r)).toEqual(["comvi_locale=uk"]);
});

test("11: SEO: canonical, hreflang alternates and og:locale on the server render; they follow a switch", async ({
  page,
  request,
}) => {
  const html = await (await get(request, "/uk/admin")).text();
  expect(html).toMatch(/<link rel="canonical" href="https:\/\/example.com\/uk\/admin">/);
  for (const [lang, href] of [
    ["en", "/admin"],
    ["uk", "/uk/admin"],
    ["de-AT", "/de-AT/admin"],
    ["x-default", "/admin"],
  ])
    expect(html).toContain(
      `<link rel="alternate" hreflang="${lang}" href="https://example.com${href}">`,
    );
  expect(html).toContain('<meta property="og:locale" content="uk_UA">');
  await page.goto("/uk/admin");
  await hydrated(page);
  await id(page, "switch-de").click();
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    "href",
    "https://example.com/de/admin",
  );
  await expect(page.locator('meta[property="og:locale"]')).toHaveAttribute("content", "de_DE");
});

test("12: page wait, hydration of a page whose namespace the server failed: no request, the unavailable branch; Retry loads once", async ({
  page,
  asked,
}) => {
  await mock.mode({ fail: ["en:account"] });
  await page.goto("/account");
  await hydrated(page);
  await page.waitForLoadState("networkidle");
  await expect(id(page, "account-title")).toHaveText(/^\s*unavailable/);
  expect(asked).toEqual([]);
  await mock.mode({});
  await id(page, "account-retry").click();
  await expect(id(page, "account-title")).toHaveText(EN_ACCOUNT.title);
  // Nested JSON, through the core's normalization.
  await expect(id(page, "account-heading")).toHaveText("Profile of Ada");
  expect(asked).toEqual(["en/account"]);
});

test("13: page wait, a client navigation: the previous page stays until the catalog is in; the loading branch is never shown", async ({
  page,
  asked,
}) => {
  await page.goto("/");
  await hydrated(page);
  await id(page, "layout-count").click();
  await page.evaluate(() => {
    const seen: string[] = ((window as unknown as { __seen: string[] }).__seen = []);
    new MutationObserver(() => {
      const t = document.querySelector('[data-testid="account-title"]')?.textContent?.trim();
      if (t && t !== seen[seen.length - 1]) seen.push(t);
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
  await mock.mode({ hold: ["en:account"] });
  await id(page, "nav-account").click();
  await expect.poll(mock.held).toContain("en:account");
  // Held: the previous page is on screen.
  await expect(id(page, "title")).toHaveText(EN["home.title"]);
  await mock.release("en:account");
  await expect(id(page, "account-title")).toHaveText(EN_ACCOUNT.title);
  expect(await seenTexts(page)).toEqual([EN_ACCOUNT.title]);
  await expect(id(page, "layout-count")).toHaveText("1");
  expect(asked).toEqual(["en/account"]);
});

test("14: page wait, a navigation to a namespace whose route fails: one request, unavailable, nothing unhandled; a revisit asks nothing; Retry once", async ({
  page,
  asked,
}) => {
  await page.goto("/uk");
  await hydrated(page);
  await mock.mode({ fail: ["uk:account", "en:account"] });
  await id(page, "nav-account").click();
  await expect(id(page, "account-title")).toHaveText(/^\s*unavailable/);
  expect(asked.sort()).toEqual(["en/account", "uk/account"]);
  await id(page, "nav-home").click();
  await expect(id(page, "title")).toHaveText(UK["home.title"]);
  await id(page, "nav-account").click();
  await expect(id(page, "account-title")).toHaveText(/^\s*unavailable/);
  expect(asked).toHaveLength(2);
  await mock.mode({});
  // `load(ns)` asks every failed pair of the namespace again: the locale's and the fallback's.
  await id(page, "account-retry").click();
  await expect(id(page, "account-title")).toHaveText(catalog("uk", "account").title);
  expect(asked.slice(2).sort()).toEqual(["en/account", "uk/account"]);
});

test("15: the private source: no session, the route answers 401 and the page renders unavailable; the client build carries no secret", async ({
  request,
}) => {
  const html = await (
    await request.get("/account", { headers: { cookie: "", "accept-language": "en" } })
  ).text();
  expect(testText(html, "account-title")).toMatch(/^unavailable/);
  // The route's own rule: 401 without the session, the catalog with it.
  const route = (cookie: string) =>
    request.get("/api/i18n/en/account", { headers: { cookie } }).then((r) => r.status());
  expect(await route("")).toBe(401);
  expect(await route("session=ok")).toBe(200);
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true }))
      if (e.isDirectory()) walk(path.join(dir, e.name));
      else files.push(path.join(dir, e.name));
  };
  walk(path.join(APP_DIR, ".output/public"));
  const client = files.map((f) => fs.readFileSync(f, "utf8")).join("\n");
  // Positive control: the browser loader's route is in the client graph.
  expect(client).toContain("/api/i18n/");
  for (const secret of [
    "comvi-e2e-server-secret-5d1c9f",
    "comviToken",
    "comviSource",
    new URL(MOCK).port,
  ])
    expect(client.includes(secret), `${secret} in .output/public`).toBe(false);
  // …and in the server, where it belongs.
  const server = fs.readFileSync(
    path.join(APP_DIR, ".output/server/chunks/nitro/nitro.mjs"),
    "utf8",
  );
  expect(server).toContain("comvi-e2e-server-secret-5d1c9f");
});

test("16: request end: every server instance is destroyed with its request, loads in flight are aborted — after a response, a thrown route, a page that throws, 30 mixed concurrent requests", async ({
  request,
}) => {
  const probe = async (reset = false) =>
    (await (await request.get(`/api/probe${reset ? "?reset" : ""}`)).json()) as {
      created: number;
      destroyed: number;
      aborted: number;
    };
  const settled = async () => {
    await expect
      .poll(async () => {
        const p = await probe();
        return p.created === p.destroyed;
      })
      .toBe(true);
    return probe(true);
  };
  await mock.mode({ hold: ["en:hang"] });
  await probe(true);
  expect((await get(request, "/api/hang")).status()).toBe(200);
  let p = await settled();
  expect(p).toEqual({ created: 1, destroyed: 1, aborted: 1 });
  expect((await get(request, "/api/throw")).status()).toBe(500);
  p = await settled();
  expect(p).toEqual({ created: 1, destroyed: 1, aborted: 1 });
  expect((await get(request, "/boom")).status()).toBe(500);
  p = await settled();
  // The page's instance (its load aborted) and the error page's: Nuxt renders the error
  // page through a request of its own, with its own instance.
  expect(p).toEqual({ created: 2, destroyed: 2, aborted: 1 });
  // The browser goes away while the page and a route still wait for a load: their
  // instances end then, and the loads are aborted (the mock still holds them).
  await mock.mode({ hold: ["uk:admin", "de:default"] });
  for (const path of ["/uk/admin", "/api/translate"]) {
    const gone = new AbortController();
    const pending = fetch(`${BASE}${path}`, {
      signal: gone.signal,
      headers: { "accept-language": path === "/uk/admin" ? "en" : "de" },
    }).catch(() => "aborted");
    const pair = path === "/uk/admin" ? "uk:admin" : "de:default";
    await expect.poll(mock.held).toContain(pair);
    gone.abort();
    await pending;
    p = await settled();
    expect(p, `${path}: ended at the disconnect`).toEqual({ created: 1, destroyed: 1, aborted: 1 });
  }
  await mock.mode({});
  const urls = ["/", "/uk/admin", "/api/translate", "/api/hang", "/api/throw", "/boom"];
  await Promise.all(
    Array.from({ length: 30 }, (_, i) =>
      get(request, urls[i % urls.length]!, i % 2 ? { "accept-language": "uk" } : {}),
    ),
  );
  p = await settled();
  expect(p.created).toBeGreaterThanOrEqual(30);
  expect(p.destroyed).toBe(p.created);
});

test("17: the whole catalog route missing (under /api and outside it): the marked catalog request fails the load; the process stays up", async ({
  page,
  request,
  asked,
}) => {
  for (const where of ["api", "out"]) {
    const html = await (await get(request, "/", { cookie: `e2e-missing=${where}` })).text();
    // No catalog in the chain: the keys, rendered; the load failed (`load_failed`).
    expect(testText(html, "title"), where).toBe("home.title");
    // The server is still up and serves an ordinary page.
    const ok = await get(request, "/", { cookie: "" });
    expect(ok.status(), where).toBe(200);
    expect(testText(await ok.text(), "title"), where).toBe(EN["home.title"]);
  }
  await page.context().addCookies([{ name: "e2e-missing", value: "api", url: BASE }]);
  await page.goto("/");
  await hydrated(page);
  await page.waitForLoadState("networkidle");
  await expect(id(page, "title")).toHaveText("home.title");
  // The browser's loader asks `/api/i18n/…` (the route exists there): the server's null is
  // kept, so hydration asks for nothing.
  expect(asked).toEqual([]);
});

/**
 * The app has the pathnames fixture's root catch-all (`[...slug].vue`) or not: the Nuxt 3 app
 * removes it in its nuxt.config (fix round E3), so a path no page matches is still a 404
 * through the route middleware there.
 */
const HAS_CATCH_ALL = !fs
  .readFileSync(path.join(APP_DIR, "nuxt.config.ts"), "utf8")
  .includes("comvi-e2e: no root catch-all");
/**
 * Nuxt versions that print their own `[nuxt] error caught during app initialization … Page not
 * found` when a 404 page that NO route matches hydrates: a plain Nuxt app without Comvi prints it
 * on exactly these (the floors of the peer range; Nuxt 4.0.0 with nitropack 2.12.9), not on
 * 3.21.11 or 4.6.2 (packages/nuxt/REFERENCE.md, Compatibility). Test 18 lets that one message
 * through on them, and requires it, so the exclusion cannot outlive the defect unnoticed. With
 * the root catch-all a route always matches and no version prints it.
 */
const NUXT_404_HYDRATION_MESSAGE = ["3.12.3", "4.0.0"];
const NUXT_VERSION: string = JSON.parse(
  fs.readFileSync(path.join(APP_DIR, "node_modules/nuxt/package.json"), "utf8"),
).version;

test("18: a translated error page is unchanged", async ({ page, request, errors }) => {
  for (const [url, locale, status] of [
    ["/boom", "en", 500],
    ["/uk/boom", "uk", 500],
    ["/xx/nope", "en", 404],
  ] as const) {
    const r = await get(request, url, { accept: "text/html" });
    expect(r.status(), url).toBe(status);
    expect(testText(await r.text(), "error-title"), url).toBe(catalog(locale)["home.title"]);
  }
  await page.goto("/xx/nope");
  await hydrated(page);
  await expect(id(page, "error-title")).toHaveText(EN["home.title"]);
  if (!HAS_CATCH_ALL && NUXT_404_HYDRATION_MESSAGE.includes(NUXT_VERSION)) {
    // Nuxt's own message, logged once or twice (3.12–3.20): every copy goes, nothing else.
    const own = (e: string) =>
      /^error: \[nuxt\] error caught during app initialization \S+: Page not found: \/xx\/nope(\n|$)/.test(
        e,
      );
    expect(
      errors.filter(own).length,
      `Nuxt ${NUXT_VERSION}'s own 404 hydration message`,
    ).toBeGreaterThan(0);
    for (let i = errors.length - 1; i >= 0; i--) if (own(errors[i]!)) errors.splice(i, 1);
  }
});

test("18b: an outside request carrying the catalog header gets the page, and so does everyone after", async ({
  request,
}) => {
  // Only a server instance's own sub-request counts as a catalog request: a visitor's header
  // renders the page, so no cache in front of the app can store a 404 for the URL.
  for (const [url, locale] of [
    ["/", "en"],
    ["/cached", "en"],
    ["/uk/cached", "uk"],
  ] as const) {
    const marked = await get(request, url, { "x-comvi-catalog": "1" });
    expect(marked.status(), url).toBe(200);
    expect(testText(await marked.text(), "title"), url).toBe(catalog(locale)["home.title"]);
    const next = await get(request, url);
    expect(next.status(), url).toBe(200);
    expect(testText(await next.text(), "title"), url).toBe(catalog(locale)["home.title"]);
  }
});

// ---------------------------------------------------------------------------------------------
// Lot B-Nuxt: localized pathnames (`comvi.pathnames` in the app's nuxt.config). Each row: the
// URL, then the page the visitor ends on (its key and params, rendered by `PageMark`), the
// final pathname, and how many redirects it took, on a direct entry (the server, every
// redirect followed by hand) and on a client navigation (the router's guards counted).
// ---------------------------------------------------------------------------------------------

const UK_ABOUT = "/uk/%D0%BF%D1%80%D0%BE-%D0%BD%D0%B0%D1%81";
const PATHNAMES: Array<{
  url: string;
  /** the page's key (`null`: the index page, which shows no mark) */
  page: string | null;
  /** only in the app with the root catch-all */
  catchAll?: boolean;
  params: Record<string, unknown>;
  final: string;
  redirects: number;
  /** A direct entry that differs from a client navigation (what the server is handed). */
  entry?: { final: string; redirects: number };
}> = [
  // a literal page, and another locale's literal redirecting to this locale's
  { url: "/de/ueber-uns", page: "/about", params: {}, final: "/de/ueber-uns", redirects: 0 },
  { url: "/de/about", page: "/about", params: {}, final: "/de/ueber-uns", redirects: 1 },
  // (`/en/ueber-uns` is the root catch-all's URL in English here: a listed `[...slug]` is
  // every locale's own record, read before another locale's literal. The matrix row without
  // a catch-all redirects it to `/about`.)
  // [slug]
  {
    url: "/de/artikel/hello",
    page: "/blog/[slug]",
    params: { slug: "hello" },
    final: "/de/artikel/hello",
    redirects: 0,
  },
  {
    url: "/de/blog/hello",
    page: "/blog/[slug]",
    params: { slug: "hello" },
    final: "/de/artikel/hello",
    redirects: 1,
  },
  // a static sibling beside the dynamic page, and the case rule (F.2 #23)
  { url: "/de/artikel/neu", page: "/blog/new", params: {}, final: "/de/artikel/neu", redirects: 0 },
  {
    url: "/de/artikel/NEU",
    page: "/blog/[slug]",
    params: { slug: "NEU" },
    final: "/de/artikel/NEU",
    redirects: 0,
  },
  // [...path], empty and not
  { url: "/de/doku", page: "/docs/[...path]", params: {}, final: "/de/doku", redirects: 0 },
  {
    url: "/de/doku/a/b",
    page: "/docs/[...path]",
    params: { path: ["a", "b"] },
    final: "/de/doku/a/b",
    redirects: 0,
  },
  // the canonical owner (B.3): one redirect, never one per hop
  { url: "/de/neu/sale", page: "/news/sale", params: {}, final: "/de/rabatt", redirects: 1 },
  { url: "/de/neu/7", page: "/news/[id]", params: { id: "7" }, final: "/de/neu/7", redirects: 0 },
  // a nested child (its own record; the parent renders around it)
  {
    url: "/de/mannschaft/anna",
    page: "/team/[member]",
    params: { member: "anna" },
    final: "/de/mannschaft/anna",
    redirects: 0,
  },
  // a root catch-all outside the map beside translated routes (F.2 #24)
  {
    catchAll: true,
    url: "/de/cms/x",
    page: "/[...slug]",
    params: { slug: ["cms", "x"] },
    final: "/de/cms/x",
    redirects: 0,
  },
  {
    catchAll: true,
    url: "/cms/x",
    page: "/[...slug]",
    params: { slug: ["cms", "x"] },
    final: "/cms/x",
    redirects: 0,
  },
  // a value outside ASCII in both hex cases, and an encoded slash kept as one segment
  { url: UK_ABOUT, page: "/about", params: {}, final: UK_ABOUT, redirects: 0 },
  {
    url: UK_ABOUT.toLowerCase(),
    page: "/about",
    params: {},
    final: UK_ABOUT,
    redirects: 1,
  },
  {
    url: "/de/artikel/a%2Fb",
    page: "/blog/[slug]",
    params: { slug: "a/b" },
    final: "/de/artikel/a%2Fb",
    redirects: 0,
  },
  // fix rounds A1 and 2 B-1: another spelling of the static page's URL goes to it (the [slug]
  // page never renders), on direct entry as on a client navigation.
  {
    url: "/de/artikel/%6Eeu",
    page: "/blog/new",
    params: {},
    final: "/de/artikel/neu",
    redirects: 1,
  },
  {
    url: "/de/%61rtikel/hello",
    page: "/blog/[slug]",
    params: { slug: "hello" },
    final: "/de/artikel/hello",
    redirects: 1,
  },
  // fix round A2: a locale prefix in another case is one redirect to the configured case
  { url: "/DE", page: null, params: {}, final: "/de", redirects: 1 },
  { url: "/DE/", page: null, params: {}, final: "/de", redirects: 1 },
  {
    url: "/DE/artikel/hello",
    page: "/blog/[slug]",
    params: { slug: "hello" },
    final: "/de/artikel/hello",
    redirects: 1,
  },
  { url: "/DE/ueber-uns", page: "/about", params: {}, final: "/de/ueber-uns", redirects: 1 },
  {
    url: "/De/doku/a",
    page: "/docs/[...path]",
    params: { path: ["a"] },
    final: "/de/doku/a",
    redirects: 1,
  },
  // fix round A3, lot D2 (5.7): /de/ is the index page, answered where it stands (no redirect
  // for a slash alone)
  { url: "/de/", page: null, params: {}, final: "/de/", redirects: 0 },
];

/** The innermost page mark (a nested child renders inside its parent's). */
const markOf = (html: string) => {
  const m = [
    ...markup(html).matchAll(/data-page="([^"]*)" data-testid="page-mark"[^>]*>([^<]*)</g),
  ].pop();
  return m && { page: m[1]!, params: JSON.parse(m[2]!.replace(/&quot;/g, '"')) };
};

const ROWS = PATHNAMES.filter((row) => HAS_CATCH_ALL || !row.catchAll);

test("19a: pathnames, direct entry: the page, its params, the final URL and the redirect count", async ({
  request,
}) => {
  for (const row of ROWS) {
    let url = row.url;
    let redirects = 0;
    let r = await get(request, url, {
      cookie: `comvi_locale=${row.final.split("/")[1] === "de" ? "de" : row.final.startsWith("/uk") ? "uk" : "en"}`,
    });
    // Every Location followed whole (path, query and hash), as a browser does.
    while (r.status() === 307 && redirects < 3) {
      redirects++;
      const next = new URL(r.headers()["location"]!, new URL(url, BASE));
      url = next.pathname;
      r = await get(request, next.pathname + next.search + next.hash);
    }
    const want = row.entry ?? row;
    expect({
      url: row.url,
      status: r.status(),
      final: url,
      redirects,
      mark: markOf(await r.text()),
    }).toEqual({
      url: row.url,
      status: 200,
      final: want.final,
      redirects: want.redirects,
      mark: row.page === null ? undefined : { page: row.page, params: row.params },
    });
  }
  // A path outside the CMS (or no page at all) is the app's 404, as before.
  expect((await get(request, "/de/nope")).status()).toBe(404);
});

test("19b: pathnames, canonical and hreflang name each locale's own path of the page", async ({
  request,
}) => {
  const html = await (await get(request, "/de/artikel/hello")).text();
  expect(html).toMatch(/<link rel="canonical" href="https:\/\/example.com\/de\/artikel\/hello">/);
  for (const [lang, href] of [
    ["en", "/blog/hello"],
    ["de", "/de/artikel/hello"],
    ["uk", "/uk/blog/hello"],
    ["x-default", "/blog/hello"],
  ])
    expect(html).toContain(
      `<link rel="alternate" hreflang="${lang}" href="https://example.com${href}">`,
    );
  const about = await (await get(request, UK_ABOUT)).text();
  expect(about).toContain(`<link rel="canonical" href="https://example.com${UK_ABOUT}">`);
  expect(about).toContain(
    '<link rel="alternate" hreflang="de" href="https://example.com/de/ueber-uns">',
  );
});

test("19c: pathnames, client navigation: the page, its params, the final URL and the redirect count", async ({
  page,
}) => {
  await page.goto("/de");
  await hydrated(page);
  for (const row of ROWS) {
    const result = await page.evaluate(async (url) => {
      const w = window as unknown as { __comviNav?: number };
      const app = (
        document.querySelector("#__nuxt") as unknown as {
          __vue_app__: { config: { globalProperties: { $router: any } } };
        }
      ).__vue_app__;
      const router = app.config.globalProperties.$router;
      // Every navigation the router starts runs the app's own global middleware first
      // (`middleware/00.nav-count.global.ts`): the route middleware's redirects are counted.
      // From an unrelated page: a redirect to the URL on screen would be a duplicate.
      await router.push("/uk/plurals");
      for (let i = 0; i < 100 && location.pathname !== "/uk/plurals"; i++)
        await new Promise((r) => setTimeout(r, 20));
      const before = w.__comviNav ?? 0;
      const failure = await router.push(url);
      for (let i = 0; i < 100; i++) {
        if (router.currentRoute.value.fullPath === location.pathname + location.search) break;
        await new Promise((r) => setTimeout(r, 20));
      }
      await new Promise((r) => requestAnimationFrame(() => r(null)));
      // The innermost page: a nested child renders inside its parent's mark.
      const mark = [...document.querySelectorAll('[data-testid="page-mark"]')].pop();
      return {
        ok:
          !document.querySelector('[data-testid="error-title"]') &&
          !(failure && failure.type !== 2 && failure.type !== 1),
        final: location.pathname,
        redirects: (w.__comviNav ?? 0) - before - 1,
        page: mark ? mark.getAttribute("data-page") : null,
        params: mark ? JSON.parse(mark.textContent!) : {},
      };
    }, row.url);
    expect({ url: row.url, ...result }).toEqual({
      url: row.url,
      ok: true,
      failure: undefined,
      final: row.final,
      redirects: row.redirects,
      page: row.page,
      params: row.params,
    });
  }
});

test("19d: direct entry in a browser: the page after hydration, the address bar, no mismatch (fix round 2, B-1)", async ({
  page,
}) => {
  const mismatches: string[] = [];
  page.on("console", (m) => /mismatch/i.test(m.text()) && mismatches.push(m.text()));
  for (const [url, final, mark] of [
    ["/de/artikel/%6Eeu", "/de/artikel/neu", "/blog/new"],
    ["/de/%61rtikel/hello", "/de/artikel/hello", "/blog/[slug]"],
    [UK_ABOUT.toLowerCase(), UK_ABOUT, "/about"],
  ] as const) {
    await page.goto(url);
    await hydrated(page);
    expect([
      url,
      new URL(page.url()).pathname,
      await page.locator('[data-testid="page-mark"]').last().getAttribute("data-page"),
    ]).toEqual([url, final, mark]);
  }
  expect(mismatches).toEqual([]);
});

test("19e: a `routeRules` redirect of an old URL goes to the rule's target, on a direct entry and in a client navigation", async ({
  page,
  request,
}) => {
  await page.goto("/uk");
  await hydrated(page);
  for (const [url, target] of [
    ["/old-plurals", "/plurals"],
    ["/de/blog/old-post", "/de/plurals"],
  ] as const) {
    const response = await request.get(url, { maxRedirects: 0 });
    expect([url, response.status(), response.headers().location]).toEqual([url, 307, target]);
    await page.evaluate(
      (to) =>
        (
          document.querySelector("#__nuxt") as unknown as {
            __vue_app__: { config: { globalProperties: { $router: any } } };
          }
        ).__vue_app__.config.globalProperties.$router.push(to),
      url,
    );
    await expect.poll(() => new URL(page.url()).pathname).toBe(target);
  }
});

test("20: the production client build carries nothing of development or validation (fix round D1)", async () => {
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true }))
      if (e.isDirectory()) walk(path.join(dir, e.name));
      else if (e.name.endsWith(".js")) files.push(path.join(dir, e.name));
  };
  walk(path.join(APP_DIR, ".output/public"));
  const client = files.map((f) => fs.readFileSync(f, "utf8")).join("\n");
  expect(client.length).toBeGreaterThan(1000);
  // Sentences only: identifiers are renamed by the minifier, so a name would pass vacuously.
  for (const text of [
    "matches the same URLs",
    "must keep the shape of its key",
    "is not available yet",
    "Please report this with your comvi.pathnames",
    // fix N7: the development-only strict-router warning
    "the router is strict",
  ])
    expect(client, text).not.toContain(text);
  // Lot D1 (5.12): an app without `comvi.domains` and `comvi.alternateLinks` ships none of their
  // code, on either side (the domains stands are the control: they carry it).
  expectNoD1Code(APP_DIR);
});

// ---------------------------------------------------------------------------------------------
// Lot C1: `false` and translated parameter values in the app's map. `/internal` is a page
// outside i18n, `/promo` is switched off in German, `/post/[slug]` names its slug in each
// locale with `useLocaleParams` (`hello` / `hallo` / `pryvit`).
// ---------------------------------------------------------------------------------------------

/** A direct entry, every redirect followed by hand: the statuses, the final URL, Set-Cookie. */
async function enter(request: APIRequestContext, url: string, cookie?: string) {
  const statuses: number[] = [];
  const cookies: string[] = [];
  let r = await get(request, url, cookie ? { cookie: `comvi_locale=${cookie}` } : {});
  for (;;) {
    statuses.push(r.status());
    const set = r.headersArray().filter((h) => h.name.toLowerCase() === "set-cookie");
    cookies.push(
      ...set.map((h) => h.value.split(";")[0]!).filter((c) => c.startsWith("comvi_locale=")),
    );
    if (r.status() !== 307 || statuses.length > 3) break;
    url = new URL(r.headers()["location"]!, new URL(url, BASE)).pathname;
    r = await get(request, url, cookie ? { cookie: `comvi_locale=${cookie}` } : {});
  }
  const html = await r.text();
  return { statuses, final: url, cookies, mark: markOf(html), html };
}

test("21a: false, direct entry: outside i18n bypassed (no cookie), 404 with a prefix, a locale switched off 404s, the others answer", async ({
  request,
}) => {
  const rows: Array<[string, string | undefined, number[], string, string | null]> = [
    ["/internal", "de", [200], "/internal", "/internal"],
    ["/de/internal", undefined, [404], "/de/internal", null],
    ["/uk/internal", "uk", [404], "/uk/internal", null],
    ["/de/promo", "de", [404], "/de/promo", null],
    ["/promo", "de", [200], "/promo", "/promo"],
    ["/uk/akciya", "uk", [200], "/uk/akciya", "/promo"],
    ["/uk/promo", "uk", [307, 200], "/uk/akciya", "/promo"],
    ["/post/hello", undefined, [200], "/post/hello", "/post/[slug]"],
    ["/de/beitrag/hallo", "de", [200], "/de/beitrag/hallo", "/post/[slug]"],
    ["/de/post/hallo", "de", [307, 200], "/de/beitrag/hallo", "/post/[slug]"],
    // fix S7: a section with a nested layout out of i18n (`ops.vue` + `ops/index.vue` + `ops/logs.vue`)
    ["/ops", "de", [200], "/ops", "/ops"],
    ["/ops/logs", "de", [200], "/ops/logs", "/ops/logs"],
    ["/de/ops/logs", undefined, [404], "/de/ops/logs", null],
  ];
  for (const [url, cookie, statuses, final, page] of rows) {
    const r = await enter(request, url, cookie);
    expect({ url, statuses: r.statuses, final: r.final, page: r.mark?.page ?? null }).toEqual({
      url,
      statuses,
      final,
      page,
    });
  }
  // A page outside i18n writes no cookie, whatever the request carries.
  expect((await enter(request, "/internal", "de")).cookies).toEqual([]);
  expect((await enter(request, "/internal")).cookies).toEqual([]);
  expect((await enter(request, "/ops/logs", "de")).cookies).toEqual([]);
  // fix N5: an HTML 404 (Nuxt renders its error page in a second app) carries ONE Set-Cookie.
  for (const url of ["/de/zzz", "/de/promo"]) {
    const r = await get(request, url, { accept: "text/html", "sec-fetch-dest": "document" });
    const set = r
      .headersArray()
      .filter((h) => h.name.toLowerCase() === "set-cookie" && h.value.startsWith("comvi_locale="));
    expect([url, r.status(), set.length <= 1]).toEqual([url, 404, true]);
  }
  // The 404s write none either.
  expect((await enter(request, "/de/internal")).cookies).toEqual([]);
  expect((await enter(request, "/de/promo")).cookies).toEqual([]);
});

test("21b: false and values in the server HTML: alternates leave the disabled locale out, none for a page outside i18n, each locale's own slug; the inert link", async ({
  request,
}) => {
  const link = (lang: string, href: string) =>
    `<link rel="alternate" hreflang="${lang}" href="https://example.com${href}">`;
  const post = (await enter(request, "/post/hello")).html;
  expect(post).toContain('<link rel="canonical" href="https://example.com/post/hello">');
  expect(post).toContain(link("de", "/de/beitrag/hallo"));
  expect(post).toContain(link("uk", "/uk/post/pryvit"));
  // The page's own links come after its values; the layout's switch renders before them on
  // the server (the named limit): the untranslated slug until hydration.
  expect(testAttr(post, "page-switch-de", "href")).toBe("/de/beitrag/hallo");
  expect(testAttr(post, "page-link-uk", "href")).toBe("/uk/post/pryvit");
  expect(testAttr(post, "switch-de", "href")).toBe("/de/beitrag/hello");
  const promo = (await enter(request, "/promo")).html;
  expect(promo).not.toContain('hreflang="de"');
  expect(promo).toContain(link("uk", "/uk/akciya"));
  const inert = /<a\b[^>]*data-testid="promo-de"[^>]*>/.exec(promo)?.[0] ?? "";
  expect(inert).toContain('role="link"');
  expect(inert).toContain('aria-disabled="true"');
  expect(inert).not.toContain("href=");
  expect(testAttr(promo, "promo-uk", "href")).toBe("/uk/akciya");
  const internal = (await enter(request, "/internal")).html;
  expect(internal).not.toContain('rel="canonical"');
  expect(internal).not.toContain('rel="alternate"');
});

test("21b2: useLocaleParams is per request: concurrent renders with an await before the values carry each its own hreflang", async ({
  request,
}) => {
  // The values live on the request's Nuxt app; the page awaits before setting them (fix N3).
  const urls = Array.from({ length: 20 }, (_, i) => (i % 2 ? "/post/hello" : "/post/world"));
  const pages = await Promise.all(urls.map((url) => get(request, url).then((r) => r.text())));
  pages.forEach((html, i) => {
    const de = /<link rel="alternate" hreflang="de" href="([^"]*)">/.exec(html)?.[1];
    expect([urls[i], de]).toEqual([
      urls[i],
      `https://example.com/de/beitrag/${urls[i] === "/post/hello" ? "hallo" : "welt"}`,
    ]);
  });
});

test("21c: in a browser: after hydration the layout's switch names the translated slug and lands there; console clean", async ({
  page,
}) => {
  await page.goto("/post/hello");
  await hydrated(page);
  await expect(id(page, "switch-de")).toHaveAttribute("href", "/de/beitrag/hallo");
  await id(page, "switch-de").click();
  await expect(page).toHaveURL(/\/de\/beitrag\/hallo$/);
  await expect(id(page, "page-mark")).toHaveText('{"slug":"hallo"}');
  expect(await cookieOf(page)).toBe("de");
  // Post → another post by a client navigation: the first post's values never reach it.
  await page.evaluate(async () => {
    const app = (
      document.querySelector("#__nuxt") as unknown as {
        __vue_app__: { config: { globalProperties: { $router: any } } };
      }
    ).__vue_app__;
    await app.config.globalProperties.$router.push("/de/beitrag/other");
  });
  await expect(id(page, "page-mark")).toHaveText('{"slug":"other"}');
  await expect(id(page, "switch-uk")).toHaveAttribute("href", "/uk/post/other");
  await page.goBack();
  await expect(id(page, "page-mark")).toHaveText('{"slug":"hallo"}');
  // Navigating away clears them: another page's switch has its own path.
  await id(page, "nav-plurals").click();
  await expect(page).toHaveURL(/\/de\/plurals$/);
  await expect(id(page, "switch-uk")).toHaveAttribute("href", "/uk/plurals");
});

test("21f: the client's cookie rule: a plain link to a page without a German URL keeps de; the switch on that page records", async ({
  page,
}) => {
  await page.goto("/de/about");
  await hydrated(page);
  await expect.poll(() => cookieOf(page)).toBe("de");
  await id(page, "raw-uk-promo").click();
  await expect(page).toHaveURL(/\/uk\/akciya$/);
  await expect(id(page, "nav-locale")).toHaveText("uk");
  expect(await cookieOf(page)).toBe("de");
  // The layout's switch on that page: the same page in another locale records it.
  await id(page, "switch-en").click();
  await expect(id(page, "nav-locale")).toHaveText("en");
  await expect(id(page, "page-mark")).toHaveAttribute("data-page", "/promo");
  await expect.poll(() => cookieOf(page)).toBe("en");
});

test("21g: a page with translated slugs and no German URL: its switch to the translated URL records, a de cookie otherwise stays", async ({
  page,
}) => {
  await page.goto("/de/about");
  await hydrated(page);
  await expect.poll(() => cookieOf(page)).toBe("de");
  await page.evaluate(async () => {
    const app = (
      document.querySelector("#__nuxt") as unknown as {
        __vue_app__: { config: { globalProperties: { $router: any } } };
      }
    ).__vue_app__;
    await app.config.globalProperties.$router.push("/en/story/hello");
  });
  await expect(id(page, "page-mark")).toHaveText('{"slug":"hello"}');
  expect(await cookieOf(page)).toBe("de");
  await expect(id(page, "switch-uk")).toHaveAttribute("href", "/uk/story/pryvit");
  await id(page, "switch-uk").click();
  await expect(page).toHaveURL(/\/uk\/story\/pryvit$/);
  await expect(id(page, "nav-locale")).toHaveText("uk");
  await expect.poll(() => cookieOf(page)).toBe("uk");
});

test("21d: in a browser: the inert link does nothing; a page outside i18n leaves the cookie alone; a client navigation to a disabled locale is the 404", async ({
  page,
}) => {
  await page.goto("/promo");
  await hydrated(page);
  expect(await cookieOf(page)).toBeUndefined();
  // Playwright refuses to act on an aria-disabled element: the events are dispatched.
  await expect(id(page, "promo-de")).toBeDisabled();
  await id(page, "promo-de").dispatchEvent("click");
  await id(page, "promo-de").dispatchEvent("keydown", { key: "Enter" });
  expect(new URL(page.url()).pathname).toBe("/promo");
  await page.goto("/internal");
  await hydrated(page);
  await expect(id(page, "page-mark")).toHaveAttribute("data-page", "/internal");
  expect(await cookieOf(page)).toBeUndefined();
  // A client navigation: the router's push to a URL the routing answers with a 404.
  const shown = await page.evaluate(async () => {
    const app = (
      document.querySelector("#__nuxt") as unknown as {
        __vue_app__: { config: { globalProperties: { $router: any } } };
      }
    ).__vue_app__;
    // The route middleware ends the navigation with Nuxt's 404: the push rejects with it.
    const failure = await app.config.globalProperties.$router.push("/de/promo").then(
      () => null,
      (e: { statusCode?: number }) => e.statusCode ?? String(e),
    );
    for (let i = 0; i < 100 && !document.querySelector('[data-testid="error-title"]'); i++)
      await new Promise((r) => setTimeout(r, 20));
    return { failure, error: !!document.querySelector('[data-testid="error-title"]') };
  });
  expect(shown).toEqual({ failure: 404, error: true });
  expect(await cookieOf(page)).toBeUndefined();
});

test("21e (fix S1): useLocaleParams belongs to the component: an aborted navigation, a KeepAlive return and a persistent parent", async ({
  page,
}) => {
  const push = (url: string) =>
    page.evaluate(async (to) => {
      const app = (
        document.querySelector("#__nuxt") as unknown as {
          __vue_app__: { config: { globalProperties: { $router: any } } };
        }
      ).__vue_app__;
      await app.config.globalProperties.$router.push(to).catch(() => {});
    }, url);
  // (a) a navigation a guard aborts: the page and its values stay
  await page.goto("/post/hello");
  await hydrated(page);
  await expect(id(page, "switch-de")).toHaveAttribute("href", "/de/beitrag/hallo");
  await push("/plurals?abort=1");
  expect(new URL(page.url()).pathname).toBe("/post/hello");
  await expect(id(page, "switch-de")).toHaveAttribute("href", "/de/beitrag/hallo");
  // (b) a kept-alive page brought back sets its values again
  await page.goto("/shop/a");
  await hydrated(page);
  await expect(id(page, "switch-de")).toHaveAttribute("href", "/de/laden/a-de");
  await push("/shop/b");
  await expect(id(page, "switch-de")).toHaveAttribute("href", "/de/laden/b-de");
  await page.goBack();
  await expect(page).toHaveURL(/\/shop\/a$/);
  await expect(id(page, "switch-de")).toHaveAttribute("href", "/de/laden/a-de");
  // (c) a persistent parent: one answer per URL, whatever the way there
  await page.goto("/club/a");
  await hydrated(page);
  await expect(id(page, "switch-de")).toHaveAttribute("href", "/de/verein/mitglied");
  await page.goto("/club/b");
  await hydrated(page);
  await push("/club/a");
  await expect(page).toHaveURL(/\/club\/a$/);
  await expect(id(page, "switch-de")).toHaveAttribute("href", "/de/verein/mitglied");
});

test("22: in the built app the module's first middleware runs before Nuxt's validate and the app's global middleware: both see the navigation noted", async ({
  page,
}) => {
  await page.goto("/admin");
  await hydrated(page);
  await page.evaluate(() => ((window as unknown as { __comviOrder: string[] }).__comviOrder = []));
  await push(page, "/validated");
  await expect(id(page, "validated-title")).toHaveText(EN["home.title"]);
  expect(
    await page.evaluate(() => (window as unknown as { __comviOrder: string[] }).__comviOrder),
  ).toEqual(["validate:true", "app:true"]);
});

// ---------------------------------------------------------------------------------------------
// COMVI-12: `definePageMeta({ localeParams })` on `/entry/[slug]` (`hello` / `hallo` / `pryvit`):
// the values are resolved before anything renders, so the layout's switch has them in the server
// HTML. `useEntry()` is the page's one request, called by its meta and its setup.
// ---------------------------------------------------------------------------------------------

/** How many times the app asked the entries API for `slug`. */
const entryAsked = async (request: APIRequestContext, slug: string) =>
  Number(await (await request.get(`/api/entries/${slug}?asked`)).text());
const pushTo = (page: Page, url: string) =>
  page.evaluate((to) => {
    const app = (
      document.querySelector("#__nuxt") as unknown as {
        __vue_app__: { config: { globalProperties: { $router: any } } };
      }
    ).__vue_app__;
    void app.config.globalProperties.$router.push(to);
  }, url);

test("23a: the layout's switch has the translated slug in the server HTML, in every locale, with one request per page", async ({
  request,
}) => {
  for (const [url, de, uk, slug] of [
    ["/entry/hello", "/de/eintrag/hallo", "/uk/entry/pryvit", "hello"],
    ["/de/eintrag/welt", "/de/eintrag/welt", "/uk/entry/svit", "welt"],
  ] as const) {
    const before = await entryAsked(request, slug);
    const { html, statuses } = await enter(request, url);
    expect(statuses).toEqual([200]);
    expect(testAttr(html, "switch-de", "href")).toBe(de);
    expect(testAttr(html, "switch-uk", "href")).toBe(uk);
    expect(html).toContain(`<link rel="alternate" hreflang="uk" href="https://example.com${uk}">`);
    expect((await entryAsked(request, slug)) - before).toBe(1);
  }
  // The API has no such entry: the page renders, the switch keeps the slug on screen.
  const none = await enter(request, "/entry/none");
  expect(none.statuses).toEqual([200]);
  expect(testAttr(none.html, "switch-de", "href")).toBe("/de/eintrag/none");
});

test("23b: concurrent requests: each its own values", async ({ request }) => {
  const urls = Array.from({ length: 20 }, (_, i) => (i % 2 ? "/entry/hello" : "/entry/world"));
  const pages = await Promise.all(urls.map((url) => get(request, url).then((r) => r.text())));
  pages.forEach((html, i) =>
    expect([urls[i], testAttr(html, "switch-de", "href")]).toEqual([
      urls[i],
      `/de/eintrag/${urls[i] === "/entry/hello" ? "hallo" : "welt"}`,
    ]),
  );
});

test("23c: in a browser: no request at hydration, one per page opened, none for a query; Back; refresh() asks again", async ({
  page,
  request,
}) => {
  const asked: string[] = [];
  page.on("request", (r) => {
    const m = /\/api\/entries\/(\w+)$/.exec(new URL(r.url()).pathname);
    if (m) asked.push(m[1]!);
  });
  await page.goto("/entry/hello");
  await hydrated(page);
  await expect(id(page, "switch-de")).toHaveAttribute("href", "/de/eintrag/hallo");
  await id(page, "entry-query").click();
  await expect(page).toHaveURL(/\?tab=b$/);
  await expect(id(page, "switch-de")).toHaveAttribute("href", "/de/eintrag/hallo?tab=b");
  expect(asked).toEqual([]);
  await pushTo(page, "/entry/world");
  await expect(id(page, "page-mark")).toHaveText('{"slug":"world"}');
  await expect(id(page, "switch-de")).toHaveAttribute("href", "/de/eintrag/welt");
  expect(asked).toEqual(["world"]);
  const before = await entryAsked(request, "world");
  await id(page, "entry-refresh").click();
  await expect(id(page, "entry-title")).toHaveText(`world ${before + 1}`);
  // The switch lands on the entry's own URL; another page's switch has its own path.
  await id(page, "switch-de").click();
  await expect(page).toHaveURL(/\/de\/eintrag\/welt$/);
  await expect(id(page, "page-mark")).toHaveText('{"slug":"welt"}');
  await expect(id(page, "switch-uk")).toHaveAttribute("href", "/uk/entry/svit");
  await id(page, "nav-plurals").click();
  await expect(id(page, "switch-uk")).toHaveAttribute("href", "/uk/plurals");
  await page.goBack();
  await expect(id(page, "switch-uk")).toHaveAttribute("href", "/uk/entry/svit");
});

test("23d: while the values load: the page on screen keeps its own switch; a click, `navigateTo()` or `setLocale()` wins", async ({
  page,
}) => {
  const start = async () => {
    await page.goto("/entry/hello");
    await hydrated(page);
    const sent = page.waitForRequest(/\/api\/entries\/slow$/);
    await pushTo(page, "/entry/slow");
    await sent;
    await expect(id(page, "switch-de")).toHaveAttribute("href", "/de/eintrag/hallo");
  };
  /** Longer than the slow answer: the overtaken navigation has ended. */
  const late = () => page.waitForTimeout(1200);

  await start();
  await id(page, "nav-plurals").click();
  await expect(page).toHaveURL(/\/plurals$/);
  await late();
  await expect(page).toHaveURL(/\/plurals$/);

  await start();
  await id(page, "goto-plurals").click();
  await expect(page).toHaveURL(/\/plurals$/);
  await late();
  await expect(page).toHaveURL(/\/plurals$/);

  await start();
  await id(page, "direct-uk").click();
  await expect(page).toHaveURL(/\/uk\/entry\/pryvit$/);
  await expect(id(page, "nav-locale")).toHaveText("uk");
  await late();
  await expect(page).toHaveURL(/\/uk\/entry\/pryvit$/);
  await expect.poll(() => cookieOf(page)).toBe("uk");
  await page.context().clearCookies({ name: "comvi_locale" });

  await start();
  await expect(id(page, "page-mark")).toHaveText('{"slug":"slow"}');
  await expect(id(page, "switch-de")).toHaveAttribute("href", "/de/eintrag/langsam");
});
