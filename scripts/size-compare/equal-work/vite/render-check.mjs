// Loads each built app in headless Chromium (files served through page.route, no server), prints
// the rendered <p> and any console error or warning, and exits 1 if an app does not render the
// text its pair expects or logs anything. argv[2]: a package.json that can resolve playwright.
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
const require = createRequire(process.argv[2]);
const { chromium } = require("playwright");
const FORMATTED = "2 items · 1,234.5 · Dec 11, 2026";
const EXPECTED = {
  bare: "2 items",
  comvi: "2 items",
  petite: "2 items",
  "petite-lean": "2 items",
  "comvi-format": FORMATTED,
  "vue-i18n-format": FORMATTED,
  "vue-i18n-lean-format": FORMATTED,
};
const browser = await chromium.launch(
  process.env.CHROME ? { executablePath: process.env.CHROME } : {},
);
let failed = false;
for (const [app, expected] of Object.entries(EXPECTED)) {
  const dist = path.resolve("apps", app, "dist");
  const page = await browser.newPage({ timezoneId: "Pacific/Kiritimati", locale: "en-US" });
  const msgs = [];
  page.on("console", (m) => {
    if (m.type() === "error" || m.type() === "warning") msgs.push(`${m.type()}: ${m.text()}`);
  });
  page.on("pageerror", (e) => msgs.push(`pageerror: ${e.message}`));
  await page.route("http://app.test/**", (route) => {
    const p = new URL(route.request().url()).pathname;
    const file = path.join(dist, p === "/" ? "index.html" : p);
    route.fulfill({
      body: fs.readFileSync(file),
      contentType: file.endsWith(".js")
        ? "text/javascript"
        : file.endsWith(".map")
          ? "application/json"
          : "text/html",
    });
  });
  await page.goto("http://app.test/");
  await page.waitForSelector("#app p");
  const text = (await page.textContent("#app p")).replace(/\s+/g, " ").trim();
  const ok = text === expected && msgs.length === 0;
  if (!ok) failed = true;
  console.log(
    `${app.padEnd(22)} <p> = ${JSON.stringify(text)}  console: ${msgs.length ? msgs.join(" | ") : "none"}  ${ok ? "OK" : "FAIL"}`,
  );
  await page.close();
}
await browser.close();
process.exit(failed ? 1 : 0);
