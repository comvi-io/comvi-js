// Bundles the two next-client fixtures with measure.mjs's configuration, writes them to
// out-next/ and runs them under Node, printing what each renders. Both must print
// <p>2 items</p>.  NODE_ENV=production node check-next-render.mjs
import * as esbuild from "esbuild";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const REACT = ["react", "react/*", "react-dom", "react-dom/*"];
const NEXT = ["next", "next/*", ...REACT];
fs.rmSync("out-next", { recursive: true, force: true });
for (const fixture of ["comvi-next-client.ts", "next-intl-client.ts"]) {
  const outfile = path.join("out-next", fixture.replace(/\.ts$/, ".mjs"));
  await esbuild.build({
    entryPoints: [path.join("fixtures", fixture)],
    bundle: true,
    minify: true,
    outfile,
    format: "esm",
    platform: "browser",
    target: "es2020",
    logLevel: "silent",
    conditions: ["production", "import", "module", "browser"],
    external: NEXT,
    define: { __DEV__: "false", "process.env.NODE_ENV": JSON.stringify("production") },
  });
  const printed = execFileSync(process.execPath, [outfile], { encoding: "utf8" }).trim();
  console.log(`${fixture.padEnd(24)} -> ${printed}`);
}
fs.rmSync("out-next", { recursive: true, force: true });
