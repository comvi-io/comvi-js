// Measures every row of this directory once, writes the bundles to out/run-<n>/ and the figures to
// results-run-<n>.json|md, then executes every bundle under Node and checks it prints the output
// its pair expects. `node measure.mjs <n>`; run.sh runs it three times and compares the runs.
//
// The esbuild settings are the parent harness's (../measure.mjs, and scripts/size-check.mjs):
// esbuild 0.28.2, bundle, minify, format esm, platform browser, target es2020, conditions
// production/import/module/browser, __DEV__ false, NODE_ENV production, the framework external on
// both sides of a pair, gzip level 9 on the minified bytes.
import esbuild from "esbuild";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";

const run = process.argv[2] ?? "1";
const CONDITIONS = ["production", "import", "module", "browser"];
const REACT = ["react", "react/*", "react-dom", "react-dom/*"];
const NEXT = ["next", "next/*", ...REACT];
const VUE = ["vue", "vue/*"];
const SVELTE = ["svelte", "svelte/*"];
// The flags a production Vite build of vue-i18n / petite-vue-i18n sets.
const VUE_I18N_LEAN = {
  __VUE_I18N_FULL_INSTALL__: "false",
  __VUE_I18N_LEGACY_API__: "false",
  __INTLIFY_PROD_DEVTOOLS__: "false",
  __VUE_PROD_DEVTOOLS__: "false",
};
const DROP = { ...VUE_I18N_LEAN, __INTLIFY_DROP_MESSAGE_COMPILER__: "true" };
const FORMATTED = "<p>2 items · 1,234.5 · Dec 11, 2026</p>";
const PLURAL = "<p>2 items</p>";

// pair, side (comvi | other | control), name, fixture, external, define, expected output
const rows = [
  // Formatting on both sides: i18next cannot leave its built-in Intl formatter out.
  [
    "vanilla",
    "comvi",
    "@comvi/core + @comvi/core/format",
    "comvi-core-format.ts",
    [],
    {},
    FORMATTED,
  ],
  [
    "vanilla",
    "other",
    "i18next (suffix-key plural, built-in formatter)",
    "i18next-core-format.ts",
    [],
    {},
    FORMATTED,
  ],
  [
    "vanilla",
    "other",
    "i18next + i18next-icu (one ICU message)",
    "i18next-icu-core-format.ts",
    [],
    {},
    FORMATTED,
  ],
  ["vanilla", "control", "@comvi/core, no formatting", "comvi-core.ts", [], {}, PLURAL],
  // Formatting on both sides: react-i18next is i18next.
  ["react", "comvi", "@comvi/react + useFormat()", "comvi-react-format.ts", REACT, {}, FORMATTED],
  [
    "react",
    "other",
    "i18next + react-i18next (suffix-key plural, built-in formatter)",
    "i18next-react-format.ts",
    REACT,
    {},
    FORMATTED,
  ],
  [
    "react",
    "other",
    "i18next + react-i18next + i18next-icu (one ICU message)",
    "i18next-icu-react-format.ts",
    REACT,
    {},
    FORMATTED,
  ],
  ["react", "control", "@comvi/react, no useFormat()", "comvi-react.ts", REACT, {}, PLURAL],
  // Formatting on neither side: petite-vue-i18n is vue-i18n's official build without n() and d().
  ["vue", "comvi", "@comvi/vue, no formatting", "comvi-vue.ts", VUE, {}, PLURAL],
  [
    "vue",
    "other",
    "petite-vue-i18n, message precompiled to AST, compiler dropped",
    "petite-vue-i18n-precompiled-ast.ts",
    VUE,
    DROP,
    PLURAL,
  ],
  [
    "vue",
    "other",
    "petite-vue-i18n, runtime compiler kept",
    "petite-vue-i18n.ts",
    VUE,
    VUE_I18N_LEAN,
    PLURAL,
  ],
  // Formatting on both sides: full vue-i18n always carries n() and d().
  ["vue-full", "comvi", "@comvi/vue + useFormat()", "comvi-vue-format.ts", VUE, {}, FORMATTED],
  [
    "vue-full",
    "other",
    "vue-i18n with n() and d(), message precompiled to AST, compiler dropped",
    "vue-i18n-precompiled-ast-format.ts",
    VUE,
    DROP,
    FORMATTED,
  ],
  [
    "vue-full",
    "other",
    "vue-i18n with n() and d(), runtime compiler kept",
    "vue-i18n-format.ts",
    VUE,
    VUE_I18N_LEAN,
    FORMATTED,
  ],
  // Formatting on both sides: next-intl formats through intl-messageformat, always in its bundle.
  [
    "next",
    "comvi",
    "@comvi/next client graph + useFormat()",
    "comvi-next-client-format.ts",
    NEXT,
    {},
    FORMATTED,
  ],
  [
    "next",
    "other",
    "next-intl client (one ICU message)",
    "next-intl-client-format.ts",
    NEXT,
    {},
    FORMATTED,
  ],
  [
    "next",
    "control",
    "@comvi/next client graph, no useFormat()",
    "comvi-next-client.ts",
    NEXT,
    {},
    PLURAL,
  ],
  // Formatting on both sides: svelte-i18n formats through intl-messageformat, always in its bundle.
  [
    "svelte",
    "comvi",
    "@comvi/svelte + useFormat()",
    "comvi-svelte-format.ts",
    SVELTE,
    {},
    FORMATTED,
  ],
  [
    "svelte",
    "other",
    "svelte-i18n (one ICU message)",
    "svelte-i18n-format.ts",
    SVELTE,
    {},
    FORMATTED,
  ],
  ["svelte", "control", "@comvi/svelte, no useFormat()", "comvi-svelte.ts", SVELTE, {}, PLURAL],
];

// .svelte components compiled with the installed compiler, as the parent harness and the size gate
// do; `generate` is "client" for the measured bundle and "server" for the render check.
const sveltePlugin = (generate) => ({
  name: "svelte-component",
  setup(build) {
    let compiler;
    build.onLoad({ filter: /\.svelte(\.js)?$/ }, async (args) => {
      compiler ??= await import("svelte/compiler");
      const source = await fs.promises.readFile(args.path, "utf8");
      const compile = args.path.endsWith(".js") ? compiler.compileModule : compiler.compile;
      const { js } = compile(source, { filename: args.path, generate, dev: false });
      return { contents: js.code, loader: "js" };
    });
  },
});

const here = path.resolve(".");
const outDir = path.join("out", `run-${run}`);
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });
const options = (fixture, external, define, generate) => ({
  entryPoints: [path.join("fixtures", fixture)],
  bundle: true,
  minify: true,
  metafile: true,
  format: "esm",
  platform: "browser",
  target: "es2020",
  logLevel: "silent",
  conditions: CONDITIONS,
  external,
  define: { __DEV__: "false", "process.env.NODE_ENV": JSON.stringify("production"), ...define },
  plugins: [sveltePlugin(generate)],
});

const out = [];
const failures = [];
for (const [pair, side, name, fixture, external, define, expected] of rows) {
  const r = await esbuild.build({ ...options(fixture, external, define, "client"), write: false });
  const code = r.outputFiles[0].contents;
  const file = path.join(outDir, fixture.replace(/\.ts$/, ".mjs"));
  fs.writeFileSync(file, code);
  // Every input must come from this directory: its fixtures or its own node_modules. A file from a
  // node_modules above it (the monorepo's) would be measured as if it were the package's.
  const inputs = Object.keys(r.metafile.inputs);
  const stray = inputs.filter((f) => !path.resolve(f).startsWith(here + path.sep));
  if (stray.length) failures.push(`${fixture}: inputs outside ${here}: ${stray.join(", ")}`);
  const versions = {};
  for (const f of inputs) {
    const m = f.match(/node_modules\/((?:@[^/]+\/)?[^/]+)\//g);
    if (!m) continue;
    const dir = f.slice(0, f.lastIndexOf(m[m.length - 1]) + m[m.length - 1].length);
    const pkg = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"));
    versions[pkg.name] = pkg.version;
  }
  // The render check: the measured bundle itself, executed under Node with its externals resolved
  // from this directory. A Svelte bundle is compiled for the browser and cannot render under Node,
  // so its check bundles the same fixture with the component compiled for the server and renders
  // it with svelte/server.
  let printed;
  if (external === SVELTE) {
    const sfile = path.join(outDir, "server-" + fixture.replace(/\.ts$/, ".mjs"));
    await esbuild.build({ ...options(fixture, external, define, "server"), outfile: sfile });
    const js = `const m = await import(${JSON.stringify(path.resolve(sfile))}); const { render } = await import("svelte/server"); console.log(render(m.App, { props: m.props }).body.replace(/<!--[\\[\\]]-->/g, ""));`;
    printed = execFileSync(process.execPath, ["--input-type=module", "-e", js], {
      encoding: "utf8",
    }).trim();
  } else {
    printed = execFileSync(process.execPath, [file], { encoding: "utf8" }).trim();
  }
  if (printed !== expected)
    failures.push(
      `${fixture}: printed ${JSON.stringify(printed)}, expected ${JSON.stringify(expected)}`,
    );
  out.push({
    pair,
    side,
    name,
    fixture,
    external,
    define,
    minBytes: code.byteLength,
    gzipBytes: zlib.gzipSync(code, { level: 9 }).byteLength,
    sha256: (await import("node:crypto")).createHash("sha256").update(code).digest("hex"),
    printed,
    versions: Object.fromEntries(Object.entries(versions).sort()),
  });
}

const meta = {
  run: Number(run),
  measuredAt: new Date().toISOString(),
  node: process.version,
  esbuild: esbuild.version,
  platform: `${os.platform()} ${os.arch()}`,
  loadAverage: os.loadavg(),
  TZ: process.env.TZ ?? null,
  conditions: CONDITIONS,
};
fs.writeFileSync(`results-run-${run}.json`, JSON.stringify({ ...meta, rows: out }, null, 2) + "\n");
let md =
  `<!-- node ${process.version} | esbuild ${esbuild.version} | ${meta.platform} | load ${meta.loadAverage.map((n) => n.toFixed(2)).join(" ")} | ${meta.measuredAt} -->\n\n` +
  `node ${process.version}, esbuild ${esbuild.version}, gzip level 9, run ${run}.\n\n` +
  "| Pair | Side | Bundle | min B | min+gz B | Prints | Packages in the bundle |\n|---|---|---|---:|---:|---|---|\n";
for (const o of out)
  md += `| ${o.pair} | ${o.side} | ${o.name} | ${o.minBytes.toLocaleString("en-US")} | ${o.gzipBytes.toLocaleString("en-US")} | \`${o.printed}\` | ${Object.entries(
    o.versions,
  )
    .map(([k, v]) => `${k}@${v}`)
    .join(", ")} |\n`;
fs.writeFileSync(`results-run-${run}.md`, md);
console.log(md);
if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
