// Loads each built app in headless Chromium (files served through page.route, no server) and
// prints the rendered <p> text and any console errors or warnings.
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
const require = createRequire(process.argv[2]); // path to a package.json that has playwright
const { chromium } = require("playwright");
const browser = await chromium.launch(
  process.env.CHROME ? { executablePath: process.env.CHROME } : {},
);
for (const app of ["bare", "comvi", "vue-i18n", "vue-i18n-lean"]) {
  const dist = path.resolve("apps", app, "dist");
  const page = await browser.newPage();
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
      contentType: file.endsWith(".js") ? "text/javascript" : "text/html",
    });
  });
  await page.goto("http://app.test/");
  await page.waitForSelector("#app p");
  console.log(
    `${app.padEnd(14)} <p> = ${JSON.stringify(await page.textContent("#app p"))}  console: ${msgs.length ? msgs.join(" | ") : "none"}`,
  );
  await page.close();
}
await browser.close();
