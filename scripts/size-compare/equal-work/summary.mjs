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
const NEITHER = "neither formats";
const pairs = [
  {
    id: "vanilla",
    how: BOTH,
    why: "i18next always carries its built-in Intl formatter; the Comvi app imports formatNumber and formatDate from @comvi/core/format",
    comvi: ["@comvi/core", esb("comvi-core-format.ts")],
    other: ["i18next", esb("i18next-core-format.ts")],
  },
  {
    id: "vanilla-icu",
    how: BOTH,
    why: "as vanilla; i18next-icu formats inside the ICU message",
    comvi: ["@comvi/core", esb("comvi-core-format.ts")],
    other: ["i18next + i18next-icu", esb("i18next-icu-core-format.ts")],
  },
  {
    id: "react",
    how: BOTH,
    why: "react-i18next is i18next, which always carries its formatter; the Comvi app calls useFormat()",
    comvi: ["@comvi/react", esb("comvi-react-format.ts")],
    other: ["i18next + react-i18next", esb("i18next-react-format.ts")],
  },
  {
    id: "react-icu",
    how: BOTH,
    why: "as react; i18next-icu formats inside the ICU message",
    comvi: ["@comvi/react", esb("comvi-react-format.ts")],
    other: ["i18next + react-i18next + i18next-icu", esb("i18next-icu-react-format.ts")],
  },
  {
    id: "vue",
    how: NEITHER,
    why: "petite-vue-i18n is vue-i18n's official translation-only build, without n() and d()",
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
    how: BOTH,
    why: "full vue-i18n always carries n() and d(); the Comvi app calls useFormat()",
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
    why: "Vite app; @intlify/unplugin-vue-i18n with module: petite-vue-i18n, defaults otherwise",
    comvi: ["@comvi/vue", viteDelta("comvi")],
    other: ["petite-vue-i18n", viteDelta("petite")],
  },
  {
    id: "vite-petite-lean",
    how: NEITHER,
    why: "Vite app; the same with dropMessageCompiler: true",
    comvi: ["@comvi/vue", viteDelta("comvi")],
    other: ["petite-vue-i18n", viteDelta("petite-lean")],
  },
  {
    id: "vite-vue-i18n",
    how: BOTH,
    why: "Vite app; vue-i18n with n() and d(), the plugin's defaults; the Comvi app calls useFormat()",
    comvi: ["@comvi/vue", viteDelta("comvi-format")],
    other: ["vue-i18n", viteDelta("vue-i18n-format")],
  },
  {
    id: "vite-vue-i18n-lean",
    how: BOTH,
    why: "Vite app; the same with fullInstall: false and dropMessageCompiler: true",
    comvi: ["@comvi/vue", viteDelta("comvi-format")],
    other: ["vue-i18n", viteDelta("vue-i18n-lean-format")],
  },
  {
    id: "nuxt",
    how: BOTH,
    why: "@nuxtjs/i18n runs on full vue-i18n (it has no petite-vue-i18n option); the Comvi app calls useFormat()",
    comvi: ["@comvi/nuxt", nuxtDelta("comvi-nuxt-format")],
    other: ["@nuxtjs/i18n", nuxtDelta("nuxt-i18n-format-lean")],
  },
  {
    id: "nuxt-default",
    how: BOTH,
    why: "as nuxt, @nuxtjs/i18n's bundle options at their defaults",
    comvi: ["@comvi/nuxt", nuxtDelta("comvi-nuxt-format")],
    other: ["@nuxtjs/i18n", nuxtDelta("nuxt-i18n-format")],
  },
  {
    id: "next",
    how: BOTH,
    why: "next-intl formats through intl-messageformat, which it always carries; the Comvi app calls useFormat()",
    comvi: ["@comvi/next", esb("comvi-next-client-format.ts")],
    other: ["next-intl", esb("next-intl-client-format.ts")],
  },
  {
    id: "svelte",
    how: BOTH,
    why: "svelte-i18n formats through intl-messageformat, which it always carries; the Comvi app calls useFormat()",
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
    how: p.how,
    why: p.why,
    comvi: { label: p.comvi[0], ...p.comvi[1] },
    other: { label: p.other[0], ...p.other[1] },
    ratio: Number((p.other[1].bytes / p.comvi[1].bytes).toFixed(4)),
    ratio1: (p.other[1].bytes / p.comvi[1].bytes).toFixed(1),
  })),
  formatCost,
};
fs.writeFileSync(path.join(dir, "pairs.json"), JSON.stringify(out, null, 2) + "\n");
let md = `# Pairs, ${out.measured}, node ${out.node}, min+gz bytes (median of three runs)\n\n| pair | how equalised | Comvi | other | ratio | artifact |\n|---|---|---:|---:|---:|---|\n`;
for (const p of out.pairs)
  md += `| ${p.id} | ${p.how}: ${p.why} | ${p.comvi.label} ${p.comvi.bytes.toLocaleString("en-US")} | ${p.other.label} ${p.other.bytes.toLocaleString("en-US")} | ${p.ratio1}× | ${p.other.artifact} (${p.comvi.row}; ${p.other.row}) |\n`;
md += `\n## What the formatters add to Comvi\n\n| row | without | with | adds |\n|---|---:|---:|---:|\n`;
for (const f of formatCost)
  md += `| ${f.label} | ${f.without.toLocaleString("en-US")} | ${f.with.toLocaleString("en-US")} | +${f.adds.toLocaleString("en-US")} |\n`;
fs.writeFileSync(path.join(dir, "PAIRS.md"), md);
console.log(md);
