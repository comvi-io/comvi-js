// Compares the three runs of one part in one process: every run must exist, hold the same non-empty
// list of rows, and agree on every field of every row (bytes, sha256, printed output, versions).
// `node compare-runs.mjs <run-1.json> <run-2.json> <run-3.json>`; exits 1 on any difference.
import fs from "node:fs";
import { isDeepStrictEqual } from "node:util";
const files = process.argv.slice(2);
if (files.length !== 3) throw new Error("usage: node compare-runs.mjs <run-1> <run-2> <run-3>");
const runs = files.map((f) => JSON.parse(fs.readFileSync(f, "utf8")));
for (const [i, r] of runs.entries())
  if (!Array.isArray(r.rows) || r.rows.length === 0) throw new Error(`${files[i]}: no rows`);
for (const i of [1, 2]) {
  if (runs[i].rows.length !== runs[0].rows.length)
    throw new Error(`${files[i]}: ${runs[i].rows.length} rows, run 1 has ${runs[0].rows.length}`);
  runs[0].rows.forEach((row, j) => {
    if (!isDeepStrictEqual(row, runs[i].rows[j]))
      throw new Error(
        `${files[i]}: row ${j} differs from run 1:\n${JSON.stringify(row)}\n${JSON.stringify(runs[i].rows[j])}`,
      );
  });
}
console.log(`${files.length} runs, ${runs[0].rows.length} rows each, identical`);
