// Port of js-sdk scripts/size-compare/measure.mjs (commit 965ab653): Vue rows, @comvi/vue from npm vs vue-i18n / petite-vue-i18n.
// Same esbuild options (bundle, minify, esm, browser, es2020, __DEV__ false, NODE_ENV production,
// conditions production/import/module/browser, framework external, gzip level 9).
// Changes from the harness: (1) the row list: Vue rows only, every row prints "2 items";
// (2) installed with npm (not pnpm), so versions are read from each bundled package's own
// package.json under node_modules instead of from a pnpm store path; (3) the bundle bytes are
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
const VUE = ["vue"];
const VUE_I18N_LEAN = {
  __VUE_I18N_FULL_INSTALL__: "false",
  __VUE_I18N_LEGACY_API__: "false",
  __INTLIFY_PROD_DEVTOOLS__: "false",
  __VUE_PROD_DEVTOOLS__: "false",
};

const DROP = { ...VUE_I18N_LEAN, __INTLIFY_DROP_MESSAGE_COMPILER__: "true" };
const PETITE_LEAN = { __INTLIFY_PROD_DEVTOOLS__: "false", __VUE_PROD_DEVTOOLS__: "false" };
const rows = [
  // group, name, fixture, external, define. Every row prints "2 items".
  ["vue", "@comvi/vue (createI18n + useI18n), ICU plural", "comvi-vue.ts", VUE, {}],
  [
    "vue",
    "vue-i18n, pipe plural, runtime compiler kept (lean flags)",
    "vue-i18n-plural.ts",
    VUE,
    VUE_I18N_LEAN,
  ],
  [
    "vue",
    "vue-i18n, pipe plural precompiled to a message function, compiler dropped (lean flags)",
    "vue-i18n-precompiled-plural.ts",
    VUE,
    DROP,
  ],
  [
    "vue",
    "vue-i18n, pipe plural precompiled to the message AST (unplugin-vue-i18n default), compiler dropped (lean flags)",
    "vue-i18n-precompiled-ast-plural.ts",
    VUE,
    DROP,
  ],
  [
    "vue-petite",
    "petite-vue-i18n, pipe plural, runtime compiler kept",
    "petite-vue-i18n-plural.ts",
    VUE,
    PETITE_LEAN,
  ],
  [
    "vue-petite",
    "petite-vue-i18n, pipe plural precompiled to the message AST, compiler dropped",
    "petite-vue-i18n-precompiled-ast-plural.ts",
    VUE,
    { ...PETITE_LEAN, __INTLIFY_DROP_MESSAGE_COMPILER__: "true" },
  ],
  ["vue-rich", "@comvi/vue + <T> imported, ICU plural", "comvi-vue-rich.ts", VUE, {}],
  [
    "vue-rich",
    "vue-i18n + <i18n-t> (Translation) imported, AST-precompiled pipe plural, compiler dropped (lean flags)",
    "vue-i18n-precompiled-ast-rich.ts",
    VUE,
    DROP,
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
