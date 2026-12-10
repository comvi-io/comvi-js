// Port of js-sdk scripts/size-compare/measure.mjs (commit 965ab653): core and React rows,
// @comvi/core and @comvi/react from npm vs i18next / i18next-icu / react-i18next.
// Same esbuild options (bundle, minify, esm, browser, es2020, __DEV__ false, NODE_ENV production,
// conditions production/import/module/browser, react external for the React rows, gzip level 9).
// Changes from the harness: (1) the row list; (2) installed with npm (not pnpm), so versions are
// read from each bundled package's own package.json under node_modules; (3) the bundle bytes are
// written to out/run-<N>/<fixture>.js with their sha256, so the three runs can be compared and the
// bundles executed (run-bundles.mjs); (4) results go to results-run-<N>.json/.md (N = argv[2]).
import esbuild from "esbuild";
import os from "node:os";
import zlib from "node:zlib";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const RUN = process.argv[2] ?? "1";
const CONDITIONS = ["production", "import", "module", "browser"];
const REACT = ["react", "react/*", "react-dom", "react-dom/*"];
const rows = [
  // group, name, fixture, external, define. Every row in a group prints the same text.
  ["core-plain", "@comvi/core, {name} message", "comvi-core.ts", [], {}],
  ["core-plain", "i18next, {{name}} message", "i18next-core.ts", [], {}],
  ["core-plural-icu", "@comvi/core, ICU plural", "comvi-core-plural.ts", [], {}],
  ["core-plural-icu", "i18next + i18next-icu, same ICU plural", "i18next-core-icu.ts", [], {}],
  ["core-plural-native", "@comvi/core, ICU plural", "comvi-core-plural.ts", [], {}],
  [
    "core-plural-native",
    "i18next, suffix keys items_one/items_other",
    "i18next-core-plural-native.ts",
    [],
    {},
  ],
  [
    "react",
    "@comvi/react (createI18n + I18nProvider + useI18n), ICU plural",
    "comvi-react.ts",
    REACT,
    {},
  ],
  ["react", "i18next + react-i18next, suffix-key plural", "i18next-react-plural.ts", REACT, {}],
  [
    "react",
    "i18next + react-i18next + i18next-icu, same ICU plural",
    "i18next-react-icu.ts",
    REACT,
    {},
  ],
];

const outDir = path.join("out", `run-${RUN}`);
fs.mkdirSync(outDir, { recursive: true });
function pkgRootOf(file) {
  // node_modules/<name>/... or node_modules/@scope/<name>/..., innermost node_modules wins
  const m = file.match(/^(.*node_modules\/((?:@[^/]+\/)?[^/]+))\//);
  return m ? { root: m[1], name: m[2] } : null;
}
const out = [];
for (const [group, name, fixture, external, define] of rows) {
  const r = await esbuild.build({
    entryPoints: [path.join("fixtures", fixture)],
    bundle: true,
    minify: true,
    write: false,
    metafile: true,
    format: "esm",
    platform: "browser",
    target: "es2020",
    logLevel: "silent",
    conditions: CONDITIONS,
    external,
    define: { __DEV__: "false", "process.env.NODE_ENV": JSON.stringify("production"), ...define },
  });
  const code = r.outputFiles[0].contents;
  const gz = zlib.gzipSync(code, { level: 9 }).byteLength;
  const bundleFile = path.join(outDir, fixture.replace(/\.ts$/, ".js"));
  fs.writeFileSync(bundleFile, code);
  const versions = {};
  const bytesInByPackage = {};
  for (const [f, info] of Object.entries(
    r.metafile.outputs[Object.keys(r.metafile.outputs)[0]].inputs,
  )) {
    const p = pkgRootOf(f);
    if (!p) continue;
    versions[p.name] ??= JSON.parse(
      fs.readFileSync(path.join(p.root, "package.json"), "utf8"),
    ).version;
    bytesInByPackage[p.name] = (bytesInByPackage[p.name] ?? 0) + info.bytesInOutput;
  }
  out.push({
    group,
    name,
    fixture,
    external,
    define,
    conditions: CONDITIONS,
    minBytes: code.byteLength,
    gzipBytes: gz,
    sha256: crypto.createHash("sha256").update(code).digest("hex"),
    bundleFile,
    versions: Object.fromEntries(Object.entries(versions).sort()),
    minBytesInOutputByPackage: bytesInByPackage,
  });
}
const now = new Date();
const stamp = now.toISOString();
const header = {
  run: RUN,
  measuredAt: stamp,
  node: process.version,
  esbuild: esbuild.version,
  platform: `${os.platform()} ${os.arch()}`,
  loadAverage: os.loadavg(),
  gzipLevel: 9,
  conditions: CONDITIONS,
};
fs.writeFileSync(
  `results-run-${RUN}.json`,
  JSON.stringify({ ...header, rows: out }, null, 2) + "\n",
);
let md =
  `<!-- run ${RUN} | node ${process.version} | esbuild ${esbuild.version} | ${os.platform()} ${os.arch()} | load ${os
    .loadavg()
    .map((n) => n.toFixed(2))
    .join(" ")} | measured ${stamp} -->\n\n` +
  `Run ${RUN}: node ${process.version}, esbuild ${esbuild.version}, gzip level 9, measured ${stamp}.\n\n` +
  "| Group | Bundle | Fixture | min B | min+gz B | sha256 (min) | Packages in the bundle |\n|---|---|---|---:|---:|---|---|\n";
for (const o of out)
  md += `| ${o.group} | ${o.name} | ${o.fixture} | ${o.minBytes.toLocaleString("en-US")} | ${o.gzipBytes.toLocaleString("en-US")} | ${o.sha256.slice(0, 16)} | ${Object.entries(
    o.versions,
  )
    .map(([k, v]) => `${k}@${v}`)
    .join(", ")} |\n`;
fs.writeFileSync(`results-run-${RUN}.md`, md);
console.log(md);
