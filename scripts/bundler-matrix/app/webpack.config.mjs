// Webpack leg of the bundler matrix. Entry/output come from the runner via
// BM_ENTRY / BM_OUT; mode comes from `--mode` so webpack applies its own
// default resolve conditions and sideEffects handling — the point of the gate
// is to observe stock consumer behavior, so nothing resolution-related is
// overridden here. The one override is the output level of the Vue cases, below.
//
// The runner always builds with `--json <out>.stats.json` and reads
// `modules[].identifier` from it (the tag-sentinel module-graph assertion), so
// the stats preset must emit modules — including the ones
// ModuleConcatenationPlugin nests in production.
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const webpack = require("webpack");

export default (env, argv) => {
  const mode = argv.mode || "production";
  const entry = process.env.BM_ENTRY;
  const out = process.env.BM_OUT;
  if (!entry || !out) throw new Error("BM_ENTRY and BM_OUT must be set");
  // Extra resolve conditions a case declares (`conditions` in run.mjs), put
  // AHEAD of webpack's own defaults ("..."), the way Next's server layer adds
  // `react-server`. Unset for every case that models a plain consumer.
  const conditions = process.env.BM_CONDITIONS ? process.env.BM_CONDITIONS.split(",") : [];

  // webpack 5.114 minifies with a printer of its own, which turns `a != null ? a : a = b` into
  // `a ?? a = b`: a SyntaxError. For a node target Vue's CommonJS build brings `@babel/parser`
  // along, which has that line, so a Vue server bundle fails to load, with or without Comvi.
  // ES2019 output has no `??` and keeps the same minifier. Only the Vue cases need it: the
  // others run webpack's defaults. Remove it once a webpack release prints the line right.
  const vueServer = path.basename(entry).startsWith("vue-");

  return {
    mode,
    entry,
    ...(vueServer && {
      optimization: {
        minimizeOptions: { javascript: { ecma: 2019, compress: { passes: 2 } } },
      },
    }),
    target: "node18",
    devtool: false,
    ...(conditions.length > 0 && { resolve: { conditionNames: [...conditions, "..."] } }),
    // A Next SERVER layer turns `"use client"` modules into client references
    // (see client-references.mjs); modelled only where the case models it.
    ...(conditions.includes("react-server") && {
      module: {
        rules: [
          {
            test: /\.m?js$/,
            include: /node_modules[\\/]@comvi[\\/]/,
            use: fileURLToPath(new URL("./client-references.mjs", import.meta.url)),
          },
        ],
      },
    }),
    output: {
      path: path.dirname(out),
      filename: path.basename(out),
      library: { type: "commonjs2" },
    },
    plugins: [
      // Vue esm-bundler feature flags (standard consumer configuration).
      new webpack.DefinePlugin({
        __VUE_OPTIONS_API__: "true",
        __VUE_PROD_DEVTOOLS__: "false",
        __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: "false",
      }),
    ],
    stats: {
      preset: "errors-warnings",
      modules: true,
      nestedModules: true,
      modulesSpace: Infinity,
      ids: true,
    },
  };
};
