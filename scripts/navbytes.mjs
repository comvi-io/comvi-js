#!/usr/bin/env node
// Per-fetch bytes of client navigation in a built Parcel Desk probe app (see
// `routing-ab/run.mjs`): land on `/` (en) → `/terms` → `/parcels` → switch to uk → Back. Every
// response to a request with an `rsc` header is recorded: its step, kind (prefetch or
// navigation), transfer size, body and gzip bytes, and whether it carries the localized table
// (the slug `posylky`).
//
//   node scripts/navbytes.mjs <app dir> [label]
//
// Prints one JSON object (the app's identity, totals per kind, every row) to stdout.
import { gzipSync } from "node:zlib";
import { chromium } from "playwright";
import { identity, serve } from "./routing-ab/serve.mjs";

const [dir, label = ""] = process.argv.slice(2);
if (!dir) {
  console.error("usage: node scripts/navbytes.mjs <app dir> [label]");
  process.exit(2);
}
const target = identity(dir);
const server = await serve(dir);
const browser = await chromium.launch();
const rows = [];
try {
  const ctx = await browser.newContext({ locale: "en-US" });
  const page = await ctx.newPage();
  let step = "land";
  const pending = [];
  page.on("response", (res) => {
    const headers = res.request().headers();
    if (!headers["rsc"]) return;
    const at = step;
    pending.push(
      (async () => {
        let body = Buffer.alloc(0);
        try {
          body = await res.body();
        } catch {
          // a body the browser did not keep (a redirect)
        }
        let sizes = {};
        try {
          sizes = await res.request().sizes();
        } catch {
          // no sizes for this response
        }
        rows.push({
          step: at,
          kind: headers["next-router-prefetch"] ? "prefetch" : "navigation",
          path: new URL(res.url()).pathname,
          status: res.status(),
          transfer: sizes.responseBodySize ?? null,
          body: body.length,
          gzip: gzipSync(body).length,
          table: body.includes("posylky"),
        });
      })(),
    );
  });
  const settle = async () => {
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(800);
  };
  const click = async (name, selector) => {
    step = name;
    await page.click(selector);
    await settle();
  };
  await page.goto(server.base + "/", { waitUntil: "load" });
  await settle();
  await click("terms", 'nav a[href$="/terms"]');
  await click("parcels", 'nav a[href$="/parcels"]');
  await click("switch-uk", "[data-testid=lang-uk]");
  step = "back";
  await page.goBack();
  await settle();
  await Promise.all(pending);
} finally {
  await browser.close();
  await server.stop();
}
const sum = (keep) =>
  rows.filter(keep).reduce(
    (a, r) => ({
      n: a.n + 1,
      transfer: a.transfer + (r.transfer || 0),
      gzip: a.gzip + r.gzip,
      table: a.table + (r.table ? 1 : 0),
    }),
    { n: 0, transfer: 0, gzip: 0, table: 0 },
  );
const totals = {
  navigation: sum((r) => r.kind === "navigation"),
  prefetch: sum((r) => r.kind === "prefetch"),
  all: sum(() => true),
};
console.log(JSON.stringify({ node: process.version, label, target, totals, rows }));
