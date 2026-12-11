// Executes every bundle of run 1 and prints what it logs first (the translated text).
import fs from "node:fs";
const dir = new URL("./out/run-1/", import.meta.url);
const orig = console.log;
for (const f of fs.readdirSync(dir).sort()) {
  let first;
  console.log = (...a) => {
    first ??= a[0];
  };
  await import(new URL(f, dir).href);
  console.log = orig;
  console.log(`${f.padEnd(44)} -> ${JSON.stringify(first)}`);
}
