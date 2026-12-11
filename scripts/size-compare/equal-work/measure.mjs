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
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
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
// vue-i18n's bundler feature flags, every one set to its leanest value: no legacy API, no global
// components (fullInstall: false), no devtools. This is not what a Vite build sets by default
// (@intlify/unplugin-vue-i18n defaults to fullInstall: true); the Vite part measures the defaults.
const VUE_I18N_LEAN = {
  __VUE_I18N_FULL_INSTALL__: "false",
  __VUE_I18N_LEGACY_API__: "false",
  __INTLIFY_PROD_DEVTOOLS__: "false",
  __VUE_PROD_DEVTOOLS__: "false",
};
const RUNTIME = { ...VUE_I18N_LEAN, __INTLIFY_DROP_MESSAGE_COMPILER__: "false" };
const DROP = { ...VUE_I18N_LEAN, __INTLIFY_DROP_MESSAGE_COMPILER__: "true" };
// Every bundle is built with __COUNT__ = 2 (the measured one) and checked again at each count
// below. "native": the count printed as is ({count}, {{count}}, {n}); "icu": # formatted for the
// locale. The date is pinned to UTC on every side and the runs use a time zone a day ahead of it.
const COUNTS = [0, 1, 2, 1234];
const items = (c, kind) =>
  `${kind === "icu" ? c.toLocaleString("en-US") : c} item${c === 1 ? "" : "s"}`;
const FORMATTED = (kind) => (c) => `<p>${items(c, kind)} · 1,234.5 · Dec 11, 2026</p>`;
const PLURAL = (kind) => (c) => `<p>${items(c, kind)}</p>`;
const FN = FORMATTED("native");
const FI = FORMATTED("icu");
const PN = PLURAL("native");
const PI = PLURAL("icu");

// pair, side (comvi | other | control), name, fixture, external, define, expected output (a
// function of the count), options
const rows = [
  // Formatting on both sides: i18next cannot leave its built-in Intl formatter out.
  [
    "vanilla",
    "comvi",
    "@comvi/core + @comvi/core/format, {count} in the plural",
    "comvi-core-format.ts",
    [],
    {},
    FN,
  ],
  [
    "vanilla-icu",
    "comvi",
    "@comvi/core + @comvi/core/format, # in the plural",
    "comvi-core-format-icu.ts",
    [],
    {},
    FI,
  ],
  [
    "vanilla",
    "other",
    "i18next (suffix-key plural, built-in formatter)",
    "i18next-core-format.ts",
    [],
    {},
    FN,
  ],
  [
    "vanilla-icu",
    "other",
    "i18next + i18next-icu (one ICU message)",
    "i18next-icu-core-format.ts",
    [],
    {},
    FI,
  ],
  ["vanilla", "control", "@comvi/core, no formatting", "comvi-core.ts", [], {}, PN],
  // Formatting on both sides: react-i18next is i18next.
  [
    "react",
    "comvi",
    "@comvi/react + useFormat(), {count} in the plural",
    "comvi-react-format.ts",
    REACT,
    {},
    FN,
  ],
  [
    "react-icu",
    "comvi",
    "@comvi/react + useFormat(), # in the plural",
    "comvi-react-format-icu.ts",
    REACT,
    {},
    FI,
  ],
  [
    "react",
    "other",
    "i18next + react-i18next (suffix-key plural, built-in formatter)",
    "i18next-react-format.ts",
    REACT,
    {},
    FN,
  ],
  [
    "react-icu",
    "other",
    "i18next + react-i18next + i18next-icu (one ICU message)",
    "i18next-icu-react-format.ts",
    REACT,
    {},
    FI,
  ],
  ["react", "control", "@comvi/react, no useFormat()", "comvi-react.ts", REACT, {}, PN],
  // No number or date formatter on either side: petite-vue-i18n is vue-i18n's official build
  // without n() and d(). Both print the count as is.
  ["vue", "comvi", "@comvi/vue, no formatting", "comvi-vue.ts", VUE, {}, PN],
  [
    "vue",
    "other",
    "petite-vue-i18n, message precompiled to AST, compiler dropped",
    "petite-vue-i18n-precompiled-ast.ts",
    VUE,
    DROP,
    PN,
  ],
  [
    "vue",
    "other",
    "petite-vue-i18n, runtime compiler kept",
    "petite-vue-i18n.ts",
    VUE,
    RUNTIME,
    PN,
  ],
  // Formatting on both sides: full vue-i18n always carries n() and d().
  ["vue-full", "comvi", "@comvi/vue + useFormat()", "comvi-vue-format.ts", VUE, {}, FN],
  [
    "vue-full",
    "other",
    "vue-i18n with n() and d(), message precompiled to AST, compiler dropped",
    "vue-i18n-precompiled-ast-format.ts",
    VUE,
    DROP,
    FN,
  ],
  [
    "vue-full",
    "other",
    "vue-i18n with n() and d(), runtime compiler kept",
    "vue-i18n-format.ts",
    VUE,
    RUNTIME,
    FN,
  ],
  // Formatting on both sides: next-intl formats the number and the date in its message.
  [
    "next",
    "comvi",
    "@comvi/next client graph + useFormat()",
    "comvi-next-client-format.ts",
    NEXT,
    {},
    FI,
  ],
  [
    "next",
    "other",
    "next-intl client (one ICU message, compiled at run time)",
    "next-intl-client-format.ts",
    NEXT,
    {},
    FI,
  ],
  [
    "next",
    "other",
    "next-intl client, experimental messages.precompile (format-only runtime)",
    "next-intl-client-format-precompiled.ts",
    NEXT,
    {},
    FI,
    { precompileNextIntl: true },
  ],
  [
    "next",
    "control",
    "@comvi/next client graph, no useFormat()",
    "comvi-next-client.ts",
    NEXT,
    {},
    PI,
  ],
  // Formatting on both sides: svelte-i18n formats the number and the date in its message.
  ["svelte", "comvi", "@comvi/svelte + useFormat()", "comvi-svelte-format.ts", SVELTE, {}, FI],
  ["svelte", "other", "svelte-i18n (one ICU message)", "svelte-i18n-format.ts", SVELTE, {}, FI],
  ["svelte", "control", "@comvi/svelte, no useFormat()", "comvi-svelte.ts", SVELTE, {}, PI],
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

// next-intl's `experimental.messages.precompile`, reproduced from next-intl 4.17.2's plugin: its
// catalogLoader compiles every message of the catalog with @eloqnt/icu-minify/compile and emits
// `export default JSON.parse(<the compiled catalog as a JSON string>)`, and its getNextConfig
// resolves use-intl/format-message to use-intl/format-message/format-only (with require.resolve,
// so the "default" export condition).
const NEXT_INTL = path.resolve("node_modules/next-intl");
const fromNextIntl = createRequire(path.join(NEXT_INTL, "package.json"));
const nextIntlPrecompile = {
  name: "next-intl-precompile",
  setup(build) {
    build.onResolve({ filter: /^use-intl\/format-message$/ }, () => ({
      path: fromNextIntl.resolve("use-intl/format-message/format-only"),
    }));
    build.onLoad({ filter: /_next-intl-en\.json$/ }, async (args) => {
      const { default: compile } = await import(fromNextIntl.resolve("@eloqnt/icu-minify/compile"));
      const decoded = JSON.parse(await fs.promises.readFile(args.path, "utf8"));
      const messages = Object.fromEntries(
        Object.entries(decoded).map(([id, message]) => [id, compile(message)]),
      );
      return {
        contents: `export default JSON.parse(${JSON.stringify(JSON.stringify(messages))});`,
        loader: "js",
      };
    });
  },
};

const here = path.resolve(".");
const outDir = path.join("out", `run-${run}`);
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(path.join(outDir, "check"), { recursive: true });
const options = (fixture, external, define, opts, generate, count) => ({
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
  define: {
    __DEV__: "false",
    "process.env.NODE_ENV": JSON.stringify("production"),
    __COUNT__: String(count),
    ...define,
  },
  plugins: [sveltePlugin(generate), ...(opts.precompileNextIntl ? [nextIntlPrecompile] : [])],
});

// Executes a bundle under Node with its externals resolved from this directory and returns what it
// prints. A Svelte bundle is compiled for the browser and cannot render under Node, so its check
// bundles the same fixture with the component compiled for the server and renders it with
// svelte/server.
const render = async (file, fixture, external, define, opts, count) => {
  if (external !== SVELTE)
    return execFileSync(process.execPath, [file], { encoding: "utf8" }).trim();
  const sfile = path.join(outDir, "check", `server-${count}-` + fixture.replace(/\.ts$/, ".mjs"));
  await esbuild.build({
    ...options(fixture, external, define, opts, "server", count),
    outfile: sfile,
  });
  const js = `const m = await import(${JSON.stringify(path.resolve(sfile))}); const { render } = await import("svelte/server"); console.log(render(m.App, { props: m.props }).body.replace(/<!--[\\[\\]]-->/g, ""));`;
  return execFileSync(process.execPath, ["--input-type=module", "-e", js], {
    encoding: "utf8",
  }).trim();
};

const out = [];
const failures = [];
for (const [pair, side, name, fixture, external, define, expected, opts = {}] of rows) {
  const r = await esbuild.build({
    ...options(fixture, external, define, opts, "client", 2),
    write: false,
  });
  const code = r.outputFiles[0].contents;
  const file = path.join(outDir, fixture.replace(/\.ts$/, ".mjs"));
  fs.writeFileSync(file, code);
  // Every input must come from this directory: its fixtures or its own node_modules. A file from a
  // node_modules above it (the monorepo's) would be measured as if it were the package's.
  const inputs = Object.keys(r.metafile.inputs);
  // The packages listed are those with at least one byte in the output, not every file parsed.
  const emitting = Object.entries(Object.values(r.metafile.outputs)[0].inputs)
    .filter(([, v]) => v.bytesInOutput > 0)
    .map(([f]) => f);
  const stray = inputs.filter((f) => !path.resolve(f).startsWith(here + path.sep));
  if (stray.length) failures.push(`${fixture}: inputs outside ${here}: ${stray.join(", ")}`);
  const versions = {};
  for (const f of emitting) {
    const m = f.match(/node_modules\/((?:@[^/]+\/)?[^/]+)\//g);
    if (!m) continue;
    const dir = f.slice(0, f.lastIndexOf(m[m.length - 1]) + m[m.length - 1].length);
    const pkg = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"));
    versions[pkg.name] = pkg.version;
  }
  // The render check: the measured bundle (count 2) itself, then the same fixture rebuilt at each
  // other count, each compared with the output its pair expects.
  const printed = {};
  for (const count of COUNTS) {
    let target = file;
    if (count !== 2) {
      target = path.join(outDir, "check", `${count}-` + fixture.replace(/\.ts$/, ".mjs"));
      await esbuild.build({
        ...options(fixture, external, define, opts, "client", count),
        outfile: target,
      });
    }
    printed[count] = await render(target, fixture, external, define, opts, count);
    if (printed[count] !== expected(count))
      failures.push(
        `${fixture} at count ${count}: printed ${JSON.stringify(printed[count])}, expected ${JSON.stringify(expected(count))}`,
      );
  }
  out.push({
    pair,
    side,
    name,
    fixture,
    external,
    define,
    options: opts,
    minBytes: code.byteLength,
    gzipBytes: zlib.gzipSync(code, { level: 9 }).byteLength,
    sha256: createHash("sha256").update(code).digest("hex"),
    printed: printed[2],
    printedByCount: printed,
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
