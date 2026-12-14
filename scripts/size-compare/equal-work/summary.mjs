// Reads one dated results directory of this harness (esbuild + Vite) and the Nuxt one, and writes
// pairs.json and PAIRS.md next to them: for every pair the cited Comvi and other figures, how the
// pair was made equal, the ratio, and the artifact each figure is read from. The pages that cite
// a pair print these numbers; nothing here is typed by hand except the pairing itself.
//   node summary.mjs results-<date>-comvi-<v> nuxt/results-<date>-comvi-<v>
import fs from "node:fs";
import path from "node:path";

const [dir, nuxtDir] = process.argv.slice(2);
const runs = [1, 2, 3].map((i) =>
  JSON.parse(fs.readFileSync(path.join(dir, `results-run-${i}.json`), "utf8")),
);
const vite = [1, 2, 3].map((i) =>
  JSON.parse(fs.readFileSync(path.join(dir, `results-vite-run-${i}.json`), "utf8")),
);
const nuxt = [1, 2, 3].map((i) =>
  fs.readFileSync(path.join(nuxtDir, `measure-run${i}.txt`), "utf8"),
);

// Every run of a part must come from the same Node, esbuild/Vite and platform, or the median mixes
// figures from different toolchains.
const same = (label, xs, key) => {
  const v = xs.map(key);
  if (v.some((x) => JSON.stringify(x) !== JSON.stringify(v[0])))
    throw new Error(`${label}: runs differ in ${JSON.stringify(v)}`);
};
same("esbuild", runs, (r) => [r.node, r.esbuild, r.platform, r.conditions]);
same("vite", vite, (r) => [r.node, r.platform, r.versions]);
if (runs[0].node !== vite[0].node) throw new Error("esbuild and Vite runs used different Nodes");
// "# measure.mjs, run <n>, <time>, node <v>, nuxt <v>": the Node and Nuxt versions must agree.
same("nuxt", nuxt, (t) => t.split("\n")[0].replace(/run \d+, [^,]+, /, ""));
if (!nuxt[0].includes(`node ${runs[0].node},`)) throw new Error("the Nuxt runs used another Node");

const median = (xs) => [...xs].sort((a, b) => a - b)[1];
const esb = (fixture) => {
  const v = runs.map((r) => r.rows.find((o) => o.fixture === fixture)?.gzipBytes);
  if (v.some((x) => x === undefined)) throw new Error(`no esbuild row ${fixture}`);
  return { bytes: median(v), runs: v, artifact: `${dir}/results-run-{1,2,3}.json`, row: fixture };
};
const viteDelta = (app) => {
  const v = vite.map((r) => r.rows.find((o) => o.app === app)?.deltaGzip);
  if (v.some((x) => x === undefined)) throw new Error(`no vite app ${app}`);
  return {
    bytes: median(v),
    runs: v,
    artifact: `${dir}/results-vite-run-{1,2,3}.json`,
    row: `${app} (delta over bare)`,
  };
};
const nuxtDelta = (app) => {
  const v = nuxt.map((t) => {
    // The first table: | app | files | min | gzip | brotli | Δ min | Δ gzip | Δ brotli |
    const line = t.split("\n").find((l) => l.startsWith(`| ${app} |`));
    if (!line) throw new Error(`no nuxt app ${app}`);
    return Number(line.split("|")[7].trim().replace("+", ""));
  });
  return {
    bytes: median(v),
    runs: v,
    artifact: `${nuxtDir}/measure-run{1,2,3}.txt`,
    row: `${app} (Δ gzip vs bare)`,
  };
};

const BOTH = "both format a number and a date";
const NEITHER = "neither calls a number or date formatter";
const LINE =
  "one message holds the line on both sides (Comvi gets the number and the date formatted by its formatters and passed in)";
const NATIVE = "the count printed as is on both sides";
const HASH = "the count formatted for the locale (#) on both sides";
// The owner's rule: both sides ship source messages and compile them at run time. A pair where the other
// side compiles at build time is measured and kept here, marked out of the rule, and not published.
const OUT = "out of the rule: the other side compiles its messages at build time";
const pairs = [
  {
    id: "vanilla",
    how: BOTH,
    why: `i18next always carries its built-in Intl formatter; ${LINE}; suffix-key plural against {count}, ${NATIVE}`,
    comvi: ["@comvi/core + @comvi/core/format", esb("comvi-core-format.ts")],
    other: ["i18next", esb("i18next-core-format.ts")],
  },
  {
    id: "vanilla-icu",
    how: BOTH,
    why: `i18next-icu formats inside the ICU message; ${LINE}; ${HASH}`,
    comvi: ["@comvi/core + @comvi/core/format", esb("comvi-core-format-icu.ts")],
    other: ["i18next + i18next-icu", esb("i18next-icu-core-format.ts")],
  },
  {
    id: "react",
    how: BOTH,
    why: `react-i18next is i18next, which always carries its formatter; the Comvi app calls useFormat(); ${LINE}; ${NATIVE}`,
    comvi: ["@comvi/react", esb("comvi-react-format.ts")],
    other: ["i18next + react-i18next", esb("i18next-react-format.ts")],
  },
  {
    id: "react-icu",
    how: BOTH,
    why: `as react, with i18next-icu formatting inside the ICU message; ${HASH}`,
    comvi: ["@comvi/react", esb("comvi-react-format-icu.ts")],
    other: ["i18next + react-i18next + i18next-icu", esb("i18next-icu-react-format.ts")],
  },
  {
    id: "vue",
    rule: OUT,
    how: NEITHER,
    why: `petite-vue-i18n is vue-i18n's official translation-only build, without n() and d(); a two-form plural, ${NATIVE}; message precompiled to the AST, compiler dropped`,
    comvi: ["@comvi/vue", esb("comvi-vue.ts")],
    other: ["petite-vue-i18n", esb("petite-vue-i18n-precompiled-ast.ts")],
  },
  {
    id: "vue-petite-runtime",
    how: NEITHER,
    why: "as vue, with petite-vue-i18n's runtime compiler kept",
    comvi: ["@comvi/vue", esb("comvi-vue.ts")],
    other: ["petite-vue-i18n", esb("petite-vue-i18n.ts")],
  },
  {
    id: "vue-full",
    rule: OUT,
    how: BOTH,
    why: `full vue-i18n always carries n() and d(); separate t(), number and date calls on both sides; ${NATIVE}; message precompiled to the AST, compiler dropped`,
    comvi: ["@comvi/vue", esb("comvi-vue-format.ts")],
    other: ["vue-i18n", esb("vue-i18n-precompiled-ast-format.ts")],
  },
  {
    id: "vue-full-runtime",
    how: BOTH,
    why: "as vue-full, with vue-i18n's runtime compiler kept",
    comvi: ["@comvi/vue", esb("comvi-vue-format.ts")],
    other: ["vue-i18n", esb("vue-i18n-format.ts")],
  },
  {
    id: "vite-petite",
    how: NEITHER,
    why: "Vite app; @intlify/unplugin-vue-i18n with module: petite-vue-i18n and runtimeOnly: false (messages compiled at run time), its other options at their defaults",
    comvi: ["@comvi/vue", viteDelta("comvi")],
    other: ["petite-vue-i18n", viteDelta("petite")],
  },
  {
    id: "vite-petite-lean",
    how: NEITHER,
    why: "Vite app; the same with __INTLIFY_PROD_DEVTOOLS__ false (the flag vue-i18n 11 reads; the plugin sets another name)",
    comvi: ["@comvi/vue", viteDelta("comvi")],
    other: ["petite-vue-i18n", viteDelta("petite-lean")],
  },
  {
    id: "vite-vue-i18n",
    how: BOTH,
    why: "Vite app; vue-i18n with n() and d(), runtimeOnly: false (messages compiled at run time), the plugin's other defaults; the Comvi app calls useFormat()",
    comvi: ["@comvi/vue", viteDelta("comvi-format")],
    other: ["vue-i18n", viteDelta("vue-i18n-format")],
  },
  {
    id: "vite-vue-i18n-lean",
    how: BOTH,
    why: "Vite app; the same with fullInstall: false and __INTLIFY_PROD_DEVTOOLS__ false",
    comvi: ["@comvi/vue", viteDelta("comvi-format")],
    other: ["vue-i18n", viteDelta("vue-i18n-lean-format")],
  },
  {
    id: "nuxt",
    how: BOTH,
    why: "client JS a nuxi build adds over the bare app; @nuxtjs/i18n runs on full vue-i18n (it has no petite-vue-i18n option), with fullInstall: false and d() with inline options, the smallest configuration tested that renders (nuxt/option-probe-2026-12-11.txt); its locale messages arrive as a separate JSON request of plain strings, not counted, and are compiled at run time (with dropMessageCompiler the raw message shows after hydration); routing without a locale prefix on both sides; the Comvi app calls useFormat()",
    comvi: ["@comvi/nuxt", nuxtDelta("comvi-nuxt-format")],
    other: ["@nuxtjs/i18n", nuxtDelta("nuxt-i18n-format-lean")],
  },
  {
    id: "nuxt-default",
    how: BOTH,
    why: "as nuxt, @nuxtjs/i18n's bundle options at their defaults and d() with a named format",
    comvi: ["@comvi/nuxt", nuxtDelta("comvi-nuxt-format")],
    other: ["@nuxtjs/i18n", nuxtDelta("nuxt-i18n-format")],
  },
  {
    id: "next",
    how: BOTH,
    why: `next-intl's default client entry compiles the ICU message at run time; ${LINE}; ${HASH}`,
    comvi: ["@comvi/next", esb("comvi-next-client-format.ts")],
    other: ["next-intl", esb("next-intl-client-format.ts")],
  },
  {
    id: "next-precompiled",
    rule: OUT,
    how: BOTH,
    why: `next-intl with its experimental messages.precompile option: the catalog compiled at build time, a format-only runtime; ${LINE}; ${HASH}`,
    comvi: ["@comvi/next", esb("comvi-next-client-format.ts")],
    other: ["next-intl (precompile)", esb("next-intl-client-format-precompiled.ts")],
  },
  {
    id: "svelte",
    how: BOTH,
    why: `svelte-i18n formats inside its ICU message through intl-messageformat; ${LINE}; ${HASH}`,
    comvi: ["@comvi/svelte", esb("comvi-svelte-format.ts")],
    other: ["svelte-i18n", esb("svelte-i18n-format.ts")],
  },
];
// What the formatters add to each Comvi row (not a pair: Comvi against itself).
const formatCost = [
  ["@comvi/core + @comvi/core/format", esb("comvi-core.ts"), esb("comvi-core-format.ts")],
  ["@comvi/react + useFormat()", esb("comvi-react.ts"), esb("comvi-react-format.ts")],
  ["@comvi/vue + useFormat()", esb("comvi-vue.ts"), esb("comvi-vue-format.ts")],
  ["@comvi/next + useFormat()", esb("comvi-next-client.ts"), esb("comvi-next-client-format.ts")],
  ["@comvi/svelte + useFormat()", esb("comvi-svelte.ts"), esb("comvi-svelte-format.ts")],
  ["@comvi/vue + useFormat(), Vite", viteDelta("comvi"), viteDelta("comvi-format")],
  [
    "@comvi/nuxt + useFormat(), nuxi build",
    nuxtDelta("comvi-nuxt"),
    nuxtDelta("comvi-nuxt-format"),
  ],
].map(([label, without, withF]) => ({
  label,
  without: without.bytes,
  with: withF.bytes,
  adds: withF.bytes - without.bytes,
}));

const out = {
  node: runs[0].node,
  measured: runs[0].measuredAt.slice(0, 10),
  pairs: pairs.map((p) => ({
    id: p.id,
    rule: p.rule ?? "in",
    how: p.how,
    why: p.why,
    comvi: { label: p.comvi[0], ...p.comvi[1] },
    other: { label: p.other[0], ...p.other[1] },
    ratio: Number((p.other[1].bytes / p.comvi[1].bytes).toFixed(4)),
    ratio1: (p.other[1].bytes / p.comvi[1].bytes).toFixed(
      p.other[1].bytes < p.comvi[1].bytes ? 2 : 1,
    ),
  })),
  formatCost,
};
fs.writeFileSync(path.join(dir, "pairs.json"), JSON.stringify(out, null, 2) + "\n");
let md = `# Pairs, ${out.measured}, node ${out.node}, min+gz bytes (median of three runs)\n\nThe rule: both sides ship source messages and compile them at run time; a pair where the other side compiles at build time is listed as measured, marked out of the rule, and not published. Every pair measured is listed, whichever side is smaller. ratio = other ÷ Comvi (below 1: Comvi is larger).\n\n| pair | rule | how equalised | Comvi | other | ratio | smaller | artifact |\n|---|---|---|---:|---:|---:|---|---|\n`;
for (const p of out.pairs)
  md += `| ${p.id} | ${p.rule === "in" ? "in" : "**out**: build-time compile"} | ${p.how}: ${p.why} | ${p.comvi.label} ${p.comvi.bytes.toLocaleString("en-US")} | ${p.other.label} ${p.other.bytes.toLocaleString("en-US")} | ${p.ratio1}× | ${p.comvi.bytes < p.other.bytes ? "Comvi" : p.other.label} | ${p.other.artifact} (${p.comvi.row}; ${p.other.row}) |\n`;
md += `\n## What the formatters add to Comvi\n\n| row | without | with | adds |\n|---|---:|---:|---:|\n`;
for (const f of formatCost)
  md += `| ${f.label} | ${f.without.toLocaleString("en-US")} | ${f.with.toLocaleString("en-US")} | +${f.adds.toLocaleString("en-US")} |\n`;
fs.writeFileSync(path.join(dir, "PAIRS.md"), md);
console.log(md);
