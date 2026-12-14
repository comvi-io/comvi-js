// Builds each app with `vite build`, sums the gzip-9 size of every client JS file in dist/,
// and reports the delta over the bare app. `node measure-vite.mjs <run>`, from a copy of this
// directory whose parents hold no node_modules but the one run.sh installs (see run.sh).
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
const RUN = process.argv[2] ?? "1";
export const APPS = [
  "bare",
  "comvi",
  "petite",
  "petite-lean",
  "comvi-format",
  "vue-i18n-format",
  "vue-i18n-lean-format",
];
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
    "petite-vue-i18n",
    "@intlify/core-base",
    "@intlify/unplugin-vue-i18n",
    "@intlify/bundle-utils",
  ].map((p) => [p, ver(p)]),
);
const rows = [];
for (const app of APPS) {
  const dir = path.join("apps", app);
  fs.rmSync(path.join(dir, "dist"), { recursive: true, force: true });
  execFileSync(
    path.resolve("../node_modules/.bin/vite"),
    ["build", "--logLevel", "warn", "--sourcemap"],
    {
      cwd: dir,
      stdio: "inherit",
    },
  );
  // Every .js file anywhere under dist/, not only dist/assets; an app with none fails the run.
  const assets = path.join(dir, "dist");
  const files = fs
    .readdirSync(assets, { recursive: true })
    .filter((f) => f.endsWith(".js"))
    .sort();
  if (files.length === 0) throw new Error(`${app}: no JS under ${assets}`);
  let min = 0,
    gz = 0;
  const per = [];
  const sources = new Set();
  for (const f of files) {
    const b = fs.readFileSync(path.join(assets, f));
    // The source map is only read here, to list the packages in the bundle and to prove none came
    // from outside this directory; the measured bytes are the JS file, without its map comment.
    const code = Buffer.from(b.toString("utf8").replace(/\n\/\/# sourceMappingURL=.*\n?$/, ""));
    // Every file must have its map, and the map must name sources: a file without one could hold
    // code from anywhere.
    const mapFile = path.join(assets, f + ".map");
    if (!fs.existsSync(mapFile)) throw new Error(`${app}: ${f} has no source map`);
    const map = JSON.parse(fs.readFileSync(mapFile, "utf8"));
    if (!map.sources?.length) throw new Error(`${app}: the map of ${f} names no sources`);
    for (const s of map.sources) sources.add(path.resolve(path.dirname(mapFile), s));
    const g = zlib.gzipSync(code, { level: 9 }).byteLength;
    min += code.byteLength;
    gz += g;
    per.push({
      file: f,
      min: code.byteLength,
      gzip: g,
      sha256: crypto.createHash("sha256").update(code).digest("hex"),
    });
  }
  const root = path.resolve("..");
  const stray = [...sources].filter((s) => !s.startsWith(root + path.sep));
  if (stray.length) throw new Error(`${app}: sources outside ${root}: ${stray.join(", ")}`);
  const packages = [
    ...new Set(
      [...sources].map((s) => s.match(/node_modules\/((?:@[^/]+\/)?[^/]+)\//)?.[1]).filter(Boolean),
    ),
  ].sort();
  rows.push({ app, files: per, min, gzip: gz, packages });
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
  )}, gzip level 9, measured ${header.measuredAt}.\n\n| app | JS files | min B | min+gz B | Δ min+gz vs bare | packages |\n|---|---:|---:|---:|---:|---|\n`;
for (const r of rows)
  md += `| ${r.app} | ${r.files.length} | ${r.min.toLocaleString("en-US")} | ${r.gzip.toLocaleString("en-US")} | ${r.app === "bare" ? "—" : "+" + r.deltaGzip.toLocaleString("en-US")} | ${r.packages.join(", ")} |\n`;
fs.writeFileSync(`results-vite-run-${RUN}.md`, md);
console.log(md);
