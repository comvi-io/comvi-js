// For each built app: starts its Nitro server (node .output/server/index.mjs) on a free port,
// fetches the server-rendered HTML, then opens the page in headless Chromium and reads the <p>
// after hydration, the requests the page made and every console error or warning. Each server is
// stopped by the PID of the process this script spawned.
//   node render-check.mjs <path to a package.json that has playwright> <appDir> [<appDir> ...]
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import net from "node:net";
import path from "node:path";
const require = createRequire(path.resolve(process.argv[2]));
const { chromium } = require("playwright");
const apps = process.argv.slice(3);
// An app whose name contains -format renders the plural, a number and a date; the bare app the count.
const FORMATTED = "2 items · 1,234.5 · Dec 11, 2026";
const expected = (app) => (path.basename(app).includes("-format") ? FORMATTED : "2 items");
const freePort = () =>
  new Promise((ok, fail) => {
    const s = net.createServer();
    s.once("error", fail);
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => ok(port));
    });
  });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch(
  process.env.CHROME ? { executablePath: process.env.CHROME } : {},
);
console.log(
  `# node ${process.version}, chromium ${browser.version()}, ${new Date().toISOString()}`,
);
console.log(
  "# SSR = <p> in the HTML the server returns; client = #__nuxt p textContent 1 s after the load event",
);
let failed = false;
for (const app of apps) {
  const port = await freePort();
  const server = spawn(process.execPath, [".output/server/index.mjs"], {
    cwd: app,
    env: { ...process.env, PORT: String(port), HOST: "127.0.0.1", NODE_ENV: "production" },
    stdio: "ignore",
  });
  const base = `http://127.0.0.1:${port}`;
  try {
    let html;
    for (let i = 0; i < 100 && html === undefined; i++) {
      try {
        const r = await fetch(base + "/");
        if (r.ok) html = await r.text();
      } catch {
        await sleep(100);
      }
    }
    if (html === undefined) throw new Error(`server for ${app} did not answer on ${base}`);
    const ssr = html.match(/<p>[^<]*<\/p>/)?.[0] ?? "(no <p>)";
    const page = await browser.newPage({ timezoneId: "Pacific/Kiritimati", locale: "en-US" });
    const msgs = [];
    page.on("console", (m) => {
      if (m.type() === "error" || m.type() === "warning") msgs.push(`${m.type()}: ${m.text()}`);
    });
    page.on("pageerror", (e) => msgs.push(`pageerror: ${e.message}`));
    await page.goto(base + "/", { waitUntil: "load" });
    await sleep(1000);
    const client = await page.evaluate(
      () => document.querySelector("#__nuxt p")?.textContent ?? null,
    );
    // the Vue app mounted on the client: hydration ran, so the text above is the client render
    const hydrated = await page.evaluate(() =>
      Boolean(document.querySelector("#__nuxt")?.__vue_app__),
    );
    const requests = await page.evaluate(() =>
      performance.getEntriesByType("resource").map((e) => new URL(e.name).pathname),
    );
    await page.close();
    // the locale messages @nuxtjs/i18n fetches at run time (not part of the client JS figure)
    const route = requests.find((r) => r.startsWith("/_i18n/"));
    const routeBody = route ? await (await fetch(base + route)).text() : null;
    const ok =
      ssr === `<p>${expected(app)}</p>` &&
      client === expected(app) &&
      hydrated &&
      msgs.length === 0;
    if (!ok) failed = true;
    console.log(
      `${path.basename(app).padEnd(38)} SSR ${ssr}  client ${JSON.stringify(client)}  hydrated ${hydrated}  ${ok ? "OK" : "NOT OK"}\n` +
        `  HTML bytes ${Buffer.byteLength(html)}; requests: ${requests.join(", ") || "none"}` +
        (route ? `\n  GET ${route} -> ${routeBody}` : "") +
        `\n  console: ${msgs.length ? msgs.join(" | ") : "none"}`,
    );
  } finally {
    process.kill(server.pid);
  }
}
await browser.close();
process.exit(failed ? 1 : 0);
