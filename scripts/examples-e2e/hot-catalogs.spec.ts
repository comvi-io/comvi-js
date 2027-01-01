import fs from "node:fs";
import { test as base, expect, type Page } from "@playwright/test";

/**
 * Step hot: a catalog saved while the example's own DEV server runs. The open page shows the new
 * text in the same document, with what the visitor typed (the SSR recipes, which have no text
 * field: what they counted) still there.
 *
 * Run by `run.mjs` only, on the example's temp copy, whose English catalog it edits.
 */

const env = (name: string): string => {
  const value = process.env[name];
  if (value === undefined) {
    throw new Error(`${name} is not set — run this through \`pnpm examples:e2e\`.`);
  }
  return value;
};

const START = env("E2E_START_PATH");
const CATALOG = env("E2E_CATALOG");
const SERVER_LOG = env("E2E_SERVER_LOG");
const CONSOLE_LOG = env("E2E_CONSOLE_LOG");
/** The kinds whose dev server renders the page. */
const rendered = ["sveltekit", "solidstart", "nuxt"].includes(env("E2E_KIND"));
const committed = fs.readFileSync(CATALOG, "utf8");
/** `/en/features` or `/features`: the gallery, whose name field the greeting repeats. */
const gallery = START.endsWith("/features");

/** The core's development report of the key this test takes out of the file. */
const REMOVED_KEY = /^\[@comvi\/\w+\] missing_key "greeting\.hello" \(en\)$/;

/** As in `scenario.spec.ts`: a `console.error` or an uncaught error fails the test. */
const test = base.extend<{ browserErrors: void }>({
  browserErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      const lines: string[] = [];
      page.on("console", (entry) => {
        lines.push(`${entry.type()}: ${entry.text()}`);
        if (entry.type() === "error" && !REMOVED_KEY.test(entry.text()))
          errors.push(`console.error: ${entry.text()}`);
      });
      page.on("pageerror", (error) => {
        lines.push(`uncaught: ${error.message}`);
        errors.push(`uncaught: ${error.message}`);
      });
      await use();
      fs.appendFileSync(CONSOLE_LOG, lines.map((line) => `[hot] ${line}\n`).join(""));
      if (errors.length > 0) {
        throw new Error(`browser errors during this test:\n${errors.join("\n")}`);
      }
    },
    { auto: true },
  ],
});

const greeting = (page: Page) => page.getByTestId("greeting");
const save = (greetingText?: string) => {
  const catalog = JSON.parse(committed) as Record<string, string | undefined>;
  expect(catalog["greeting.hello"]).toBe("Hello, {name}! Good to see you again.");
  catalog["greeting.hello"] = greetingText;
  fs.writeFileSync(CATALOG, JSON.stringify(catalog, null, 2));
};

/** Opens the page and changes its state, once it answers input (a server render hydrates first). */
async function open(page: Page): Promise<void> {
  await page.goto(START);
  await page.waitForLoadState("networkidle");
  if (gallery) {
    await expect(async () => {
      await page.getByTestId("name-input").fill("Grace");
      await expect(greeting(page)).toContainText("Grace", { timeout: 1_000 });
    }).toPass();
  } else {
    await expect(async () => {
      await page.getByTestId("cart-inc").click();
      await expect(page.getByTestId("cart")).toHaveText("2 items in your cart", { timeout: 1_000 });
    }).toPass();
  }
  await page.evaluate(() => {
    (window as { sameDocument?: boolean }).sameDocument = true;
  });
}

async function expectKept(page: Page): Promise<void> {
  expect(await page.evaluate(() => (window as { sameDocument?: boolean }).sameDocument)).toBe(true);
  if (gallery) await expect(page.getByTestId("name-input")).toHaveValue("Grace");
  else await expect(page.getByTestId("cart")).toHaveText("2 items in your cart");
}

test.beforeAll(async ({ browser }) => {
  test.setTimeout(150_000);
  // A cold dev server: Vite pre-bundles what the first visit asks for, and may reload that page.
  const page = await browser.newPage();
  await expect(async () => {
    await page.goto(START);
    await expect(greeting(page)).toHaveText("Hello, Ada! Good to see you again.", {
      timeout: 5_000,
    });
  }).toPass({ timeout: 120_000 });
  await page.waitForLoadState("networkidle");
  await page.close();
});
test.afterEach(() => fs.writeFileSync(CATALOG, committed));

test("hot: a saved catalog is on the page in place; a reload has it too", async ({ page }) => {
  const name = gallery ? "Grace" : "Ada";
  await open(page);

  await test.step("saved: the new text, the same document and state", async () => {
    save("Edited, {name}.");
    await expect(greeting(page)).toHaveText(`Edited, ${name}.`);
    await expectKept(page);
    const html = await (await page.request.get(START)).text();
    expect(html.includes("Edited, Ada.")).toBe(rendered);
  });

  await test.step("a half-written file changes nothing", async () => {
    fs.writeFileSync(CATALOG, '{ "greeting.hello": ');
    await expect
      .poll(() => fs.readFileSync(SERVER_LOG, "utf8"))
      .toMatch(/@comvi\/.*en\.json: invalid JSON/);
    await expect(greeting(page)).toHaveText(`Edited, ${name}.`);
    await expectKept(page);
  });

  await test.step("the last of quick saves wins", async () => {
    save("First, {name}.");
    save("Second, {name}.");
    save("Last, {name}.");
    await expect(greeting(page)).toHaveText(`Last, ${name}.`);
    await expectKept(page);
  });

  await test.step("a key taken out of the file has no text", async () => {
    save(undefined);
    await expect(greeting(page)).toHaveText("greeting.hello");
    await expectKept(page);
  });

  await test.step("put back, then reloaded: the server and a new page have it", async () => {
    save("Back, {name}.");
    await expect(greeting(page)).toHaveText(`Back, ${name}.`);
    await expectKept(page);
    await page.reload();
    await expect(greeting(page)).toHaveText("Back, Ada.");
  });
});
