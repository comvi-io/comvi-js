// Builds each app with `vite build` (three times, from scratch), sums the gzip-9 size of every
// client JS file in dist/assets, and reports the delta over the bare app. Run 1..3 = argv[2].
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import crypto from "node:crypto";
const RUN = process.argv[2] ?? "1";
const APPS = ["bare", "comvi", "vue-i18n", "vue-i18n-lean"];
const ver = (p) =>
  JSON.parse(fs.readFileSync(path.join("..", "node_modules", p, "package.json"), "utf8")).version;
const versions = Object.fromEntries(
  [
    "vite",
    "@vitejs/plugin-vue",
    "vue",
    "@comvi/vue",
    "@comvi/core",
    "vue-i18n",
    "@intlify/core-base",
    "@intlify/unplugin-vue-i18n",
    "@intlify/bundle-utils",
  ].map((p) => [p, ver(p)]),
);
const rows = [];
for (const app of APPS) {
  const dir = path.join("apps", app);
  fs.rmSync(path.join(dir, "dist"), { recursive: true, force: true });
  execFileSync(path.resolve("../node_modules/.bin/vite"), ["build", "--logLevel", "warn"], {
    cwd: dir,
    stdio: "inherit",
  });
  const assets = path.join(dir, "dist", "assets");
  const files = fs
    .readdirSync(assets)
    .filter((f) => f.endsWith(".js"))
    .sort();
  let min = 0,
    gz = 0;
  const per = [];
  for (const f of files) {
    const b = fs.readFileSync(path.join(assets, f));
    const g = zlib.gzipSync(b, { level: 9 }).byteLength;
    min += b.byteLength;
    gz += g;
    per.push({
      file: f,
      min: b.byteLength,
      gzip: g,
      sha256: crypto.createHash("sha256").update(b).digest("hex"),
    });
  }
  rows.push({ app, files: per, min, gzip: gz });
}
const bare = rows.find((r) => r.app === "bare");
for (const r of rows) {
  r.deltaMin = r.min - bare.min;
  r.deltaGzip = r.gzip - bare.gzip;
}
const header = {
  run: RUN,
  measuredAt: new Date().toISOString(),
  node: process.version,
  platform: `${os.platform()} ${os.arch()}`,
  gzipLevel: 9,
  versions,
};
fs.writeFileSync(
  `results-vite-run-${RUN}.json`,
  JSON.stringify({ ...header, rows }, null, 2) + "\n",
);
let md = `Run ${RUN}: node ${process.version}, ${Object.entries(versions)
  .map(([k, v]) => `${k}@${v}`)
  .join(
    ", ",
  )}, gzip level 9, measured ${header.measuredAt}.\n\n| app | JS files | min B | min+gz B | Δ min+gz vs bare | sha256 (first file) |\n|---|---:|---:|---:|---:|---|\n`;
for (const r of rows)
  md += `| ${r.app} | ${r.files.length} | ${r.min.toLocaleString("en-US")} | ${r.gzip.toLocaleString("en-US")} | ${r.app === "bare" ? "—" : "+" + r.deltaGzip.toLocaleString("en-US")} | ${r.files[0].sha256.slice(0, 16)} |\n`;
fs.writeFileSync(`results-vite-run-${RUN}.md`, md);
console.log(md);
