#!/usr/bin/env node
// Routing A/B: serve two builds of the Parcel Desk probe app (`/`, `/parcels` with its Ukrainian
// slug `/uk/posylky`, `/parcels/new`, `/terms`, a `lang-<locale>` switcher), render every screen
// in both locales, drive the form and the switcher, and diff what a visitor sees: text,
// `html[lang]`, links, URLs after a switch, cookies, console errors.
//
//   node scripts/routing-ab/run.mjs <baseline app dir> <candidate app dir> [--dump]
//
// Both apps must be built (`next build`, Turbopack or `--webpack`). The log opens with each
// build's identity (`serve.mjs`); the exit code is the number of differing entries (0: same).
import { chromium } from "playwright";
import { identity, serve } from "./serve.mjs";

const SCREENS = [
  ["en home", "/"],
  ["uk home", "/uk"],
  ["en parcels", "/parcels"],
  ["uk parcels", "/uk/posylky"],
  ["en form", "/parcels/new"],
  ["uk form", "/uk/parcels/new"],
  ["en terms", "/terms"],
  ["uk terms", "/uk/terms"],
];

async function collect(browser, base) {
  const ctx = await browser.newContext({ locale: "en-US" });
  const page = await ctx.newPage();
  const logged = [];
  page.on("console", (m) => {
    if (m.type() === "error" || m.type() === "warning") logged.push(m.text());
  });
  page.on("pageerror", (e) => logged.push(String(e)));
  const out = {};
  const text = () => page.evaluate(() => document.body.innerText.replace(/\u00a0|\u202f/g, " "));
  for (const [name, at] of SCREENS) {
    await ctx.clearCookies();
    await page.goto(base + at, { waitUntil: "load" });
    await page.locator("main h1").first().waitFor();
    out[name] = await text();
    out[name + " html[lang]"] = await page.evaluate(() => document.documentElement.lang);
    out[name + " links"] = await page.evaluate(() =>
      [...document.querySelectorAll("a")].map((a) => a.getAttribute("href")).join(" "),
    );
    if (name.endsWith("home")) {
      for (const n of [0, 1, 3, 5, 21]) {
        await page.click(`[data-testid=count-${n}]`);
        out[`${name} count ${n}`] = await page.textContent("[data-testid=summary]");
      }
    }
    if (name.endsWith("form")) {
      await page.click("button[type=submit]");
      await page.waitForSelector("[data-testid=error-summary]");
      out[name + " empty submit"] = await text();
      await page.fill("input[name=recipient]", "A");
      await page.fill("input[name=email]", "bad");
      await page.fill("input[name=weight]", "40");
      await page.click("button[type=submit]");
      out[name + " invalid submit"] = await text();
      await page.fill("input[name=recipient]", "Alice");
      await page.fill("input[name=email]", "a@b.co");
      await page.fill("input[name=weight]", "2");
      await page.click("button[type=submit]");
      await page.waitForSelector("[data-testid=success]");
      out[name + " valid submit"] = await text();
      // errors on screen, then a language switch
      await page.fill("input[name=recipient]", "");
      await page.click("button[type=submit]");
      await page.waitForSelector("[data-testid=error-summary]");
      const other = name.startsWith("en") ? "uk" : "en";
      await page.click(`[data-testid=lang-${other}]`);
      await page.waitForFunction((l) => document.documentElement.lang === l, other);
      await page.waitForTimeout(500);
      out[name + " after switch"] = await text();
      out[name + " after switch url"] = new URL(page.url()).pathname;
      await page.evaluate(() => sessionStorage.clear());
    }
  }
  // the switcher on /parcels, then a cold visit of /
  await page.goto(base + "/parcels", { waitUntil: "load" });
  await page.click("[data-testid=lang-uk]");
  await page.waitForFunction(() => document.documentElement.lang === "uk");
  out["switch from /parcels -> url"] = new URL(page.url()).pathname;
  await page.goto(base + "/", { waitUntil: "load" });
  out["revisit / after switch -> url"] = new URL(page.url()).pathname;
  out["cookies"] = (await ctx.cookies())
    .map((c) => `${c.name}=${c.value} ${c.expires === -1 ? "session" : "persistent"}`)
    .join("; ");
  await ctx.close();
  // a first visit from a Ukrainian browser
  const ctx2 = await browser.newContext({ locale: "uk-UA" });
  const p2 = await ctx2.newPage();
  await p2.goto(base + "/", { waitUntil: "load" });
  out["first visit uk browser / -> url"] = new URL(p2.url()).pathname;
  await p2.goto(base + "/terms", { waitUntil: "load" });
  out["first visit uk browser /terms -> url"] = new URL(p2.url()).pathname;
  await ctx2.close();
  out["console errors/warnings"] = logged.join("\n") || "(none)";
  return out;
}

const [a, b] = process.argv.slice(2).filter((x) => !x.startsWith("--"));
if (!a || !b) {
  console.error(
    "usage: node scripts/routing-ab/run.mjs <baseline app dir> <candidate app dir> [--dump]",
  );
  process.exit(2);
}
const apps = { baseline: a, candidate: b };
console.log(`# routing A/B ${new Date().toISOString()} node ${process.version}`);
for (const [label, dir] of Object.entries(apps))
  console.log(`# ${label}`, JSON.stringify(identity(dir)));

const browser = await chromium.launch();
const res = {};
try {
  for (const [label, dir] of Object.entries(apps)) {
    const server = await serve(dir);
    try {
      res[label] = await collect(browser, server.base);
    } finally {
      await server.stop();
    }
  }
} finally {
  await browser.close();
}

let diffs = 0;
for (const key of Object.keys(res.baseline)) {
  const x = res.baseline[key];
  const y = res.candidate[key];
  if (x === y) {
    console.log(`SAME  ${key}`);
    continue;
  }
  diffs++;
  console.log(`DIFF  ${key}`);
  const xl = String(x).split("\n");
  const yl = String(y).split("\n");
  for (let i = 0; i < Math.max(xl.length, yl.length); i++)
    if (xl[i] !== yl[i]) console.log(`   baseline:  ${xl[i]}\n   candidate: ${yl[i]}`);
}
console.log(`\n${diffs} differing entries`);
if (process.argv.includes("--dump")) console.log(JSON.stringify(res, null, 1));
process.exitCode = Math.min(diffs, 100);
